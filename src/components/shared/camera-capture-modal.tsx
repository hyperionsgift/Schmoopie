'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Camera,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  AlertCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CameraCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCapture: (file: File) => void;
  title?: string;
  description?: string;
  defaultFacingMode?: 'environment' | 'user';
}

export function CameraCaptureModal({
  open,
  onOpenChange,
  onCapture,
  title = 'Take a Photo',
  description = 'Frame your shot and tap the shutter button.',
  defaultFacingMode = 'environment',
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(defaultFacingMode);
  const [isStarting, setIsStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError(null);
      setIsStarting(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setIsStarting(false);
        setCameraError(
          'Live in-app camera is unavailable in this browser. Use your device camera below instead.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera (e.g. desktop webcam without facingMode)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission was denied. Allow camera access in your browser/app settings, or tap "Open Device Camera" below.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera was detected on this device.');
        } else {
          setCameraError(
            'Could not start the live camera preview. Tap "Open Device Camera" below to snap a photo.'
          );
        }
      } finally {
        setIsStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      if (capturedUrl) URL.revokeObjectURL(capturedUrl);
      setCapturedUrl(null);
      setCapturedFile(null);
      setCameraError(null);
      setFacingMode(defaultFacingMode);
      return;
    }

    if (!capturedUrl) {
      startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, facingMode]);

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror captured selfie if front camera was active
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `schmoopie-photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        const preview = URL.createObjectURL(blob);
        stopStream();
        setCapturedFile(file);
        setCapturedUrl(preview);
      },
      'image/jpeg',
      0.9
    );
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
    startCamera(facingMode);
  };

  const handleConfirm = () => {
    if (!capturedFile) return;
    onCapture(capturedFile);
    onOpenChange(false);
  };

  const handleFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;
    onCapture(file);
    onOpenChange(false);
  };

  const handleFlipCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-lg bg-card border-primary/25 shadow-2xl p-4 sm:p-5"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-xl">
            <Camera className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <input
          ref={fallbackInputRef}
          type="file"
          accept="image/*"
          capture={facingMode}
          className="hidden"
          onChange={handleFallbackFile}
        />

        <div className="relative w-full aspect-[4/3] sm:aspect-[4/3] overflow-hidden rounded-2xl bg-black border border-border/70 flex items-center justify-center">
          {capturedUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={capturedUrl}
              alt="Captured preview"
              className="h-full w-full object-contain bg-black"
            />
          ) : cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-sm">
              <AlertCircle className="h-9 w-9 text-amber-400 mx-auto" />
              <p className="text-xs text-white/85 leading-relaxed">{cameraError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  className="schmoopie-cta rounded-full text-xs"
                  onClick={() => fallbackInputRef.current?.click()}
                >
                  <Camera className="h-3.5 w-3.5 mr-1.5" />
                  Open Device Camera
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="rounded-full text-xs"
                  onClick={() => startCamera(facingMode)}
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                  Retry Live View
                </Button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={cn(
                  'h-full w-full object-cover',
                  facingMode === 'user' && '-scale-x-100'
                )}
              />
              {isStarting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white text-xs">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />
                  <span>Starting camera...</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          {capturedUrl ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="rounded-full flex-1"
                onClick={handleRetake}
              >
                <RotateCcw className="h-4 w-4 mr-1.5" />
                Retake
              </Button>
              <Button
                type="button"
                className="schmoopie-cta rounded-full flex-1 font-semibold"
                onClick={handleConfirm}
              >
                <Check className="h-4 w-4 mr-1.5" />
                Use Photo
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full text-xs"
                onClick={handleFlipCamera}
                disabled={isStarting || Boolean(cameraError)}
              >
                <SwitchCamera className="h-4 w-4 mr-1.5" />
                Flip
              </Button>

              <Button
                type="button"
                size="lg"
                className="schmoopie-cta rounded-full px-7 font-semibold"
                onClick={handleCaptureFrame}
                disabled={isStarting || Boolean(cameraError)}
              >
                <Camera className="h-4 w-4 mr-2" />
                Snap Photo
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full text-xs text-muted-foreground"
                onClick={() => fallbackInputRef.current?.click()}
                title="Use native phone camera"
              >
                Native
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
