'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Crosshair, ImagePlus, RefreshCw, RotateCcw, Smartphone, X } from 'lucide-react';

interface CameraCaptureModalProps {
  onCaptureFile: (file: File) => void;
  onClose: () => void;
}

export function CameraCaptureModal({ onCaptureFile, onClose }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCamInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [camState, setCamState] = useState<'starting' | 'live' | 'error'>('starting');
  const [camError, setCamError] = useState('');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [focusReticle, setFocusReticle] = useState<{ xPct: number; yPct: number; key: number } | null>(null);
  const [focusDistRange, setFocusDistRange] = useState<{ min: number; max: number; step: number; val: number } | null>(null);
  const [focusLabel, setFocusLabel] = useState<'Auto' | 'Focusing...' | 'Manual'>('Auto');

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
    async (facing: 'environment' | 'user') => {
      stopStream();
      setCamState('starting');
      setCamError('');

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCamState('error');
        setCamError(
          typeof window !== 'undefined' && !window.isSecureContext
            ? 'Live browser viewfinder requires HTTPS or localhost. Use "Device Camera App" or HTTPS below.'
            : 'Camera API is unavailable in this browser context. Use "Device Camera App" below.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            },
            audio: false,
          });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
              audio: false,
            });
          } catch {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          }
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & {
              focusDistance?: { min?: number; max?: number; step?: number };
              focusMode?: string[];
            };
            if (caps?.focusDistance && typeof caps.focusDistance.min === 'number' && typeof caps.focusDistance.max === 'number') {
              const cur = (track.getSettings() as MediaTrackSettings & { focusDistance?: number }).focusDistance;
              setFocusDistRange({
                min: caps.focusDistance.min,
                max: caps.focusDistance.max,
                step: caps.focusDistance.step || 0.05,
                val: typeof cur === 'number' ? cur : (caps.focusDistance.min + caps.focusDistance.max) * 0.5,
              });
            } else {
              setFocusDistRange(null);
            }
          } catch {
            setFocusDistRange(null);
          }
        }
        setFocusLabel('Auto');
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCamState('live');
      } catch (err: any) {
        setCamState('error');
        setCamError(
          err?.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access or use "Device Camera App" / "Choose Image".'
            : err?.message || 'No live camera detected. Use "Device Camera App" or pick an image.'
        );
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!capturedUrl) {
      startCamera(facingMode);
    }
    return () => stopStream();
  }, [facingMode, capturedUrl, startCamera, stopStream]);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const filename = `camera-${Date.now()}.jpg`;
        const file = new File([blob], filename, { type: 'image/jpeg' });
        const preview = URL.createObjectURL(blob);
        setCapturedFile(file);
        setCapturedUrl(preview);
        stopStream();
      },
      'image/jpeg',
      0.92
    );
  };

  const applyTapFocus = async (normX: number, normY: number) => {
    const xPct = Math.max(6, Math.min(94, normX * 100));
    const yPct = Math.max(8, Math.min(92, normY * 100));
    setFocusReticle({ xPct, yPct, key: Date.now() });
    setFocusLabel('Focusing...');
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({
          advanced: [{ pointsOfInterest: [{ x: normX, y: normY }], focusMode: 'single-shot' } as any],
        });
      } catch {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as any],
          });
        } catch {
          // Device/browser ignores focus constraints cleanly
        }
      }
    }
    setTimeout(() => {
      setFocusLabel((cur) => (cur === 'Focusing...' ? 'Auto' : cur));
    }, 900);
    setTimeout(() => {
      setFocusReticle((r) => (r && Date.now() - r.key >= 1100 ? null : r));
    }, 1250);
  };

  const handleManualFocusChange = async (val: number) => {
    setFocusDistRange((prev) => (prev ? { ...prev, val } : prev));
    setFocusLabel('Manual');
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && typeof track.applyConstraints === 'function') {
      try {
        await track.applyConstraints({
          advanced: [{ focusMode: 'manual', focusDistance: val } as any],
        });
      } catch {
        // Fallback silently
      }
    }
  };

  const handleRetake = () => {
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    setCapturedUrl(null);
    setCapturedFile(null);
  };

  const handleConfirmInsert = () => {
    if (!capturedFile) return;
    const file = capturedFile;
    if (capturedUrl) URL.revokeObjectURL(capturedUrl);
    stopStream();
    onCaptureFile(file);
    onClose();
  };

  return (
    <div className="ab-modal-backdrop">
      <div className="ab-modal">
        <div className="ab-modal__header">
          <div className="ab-row">
            <Camera size={20} color="#34d399" />
            <div>
              <h2>Take Photo or Capture Image</h2>
              <p>Snap a live photo with your camera, launch your phone camera app, or pick a screenshot.</p>
            </div>
          </div>
          <button
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="ab-btn ab-btn--ghost ab-btn--icon"
            aria-label="Close Camera"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ab-modal__body">
          <input
            ref={nativeCamInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="ab-hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                stopStream();
                onCaptureFile(f);
                onClose();
              }
              e.target.value = '';
            }}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*,video/*"
            className="ab-hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                stopStream();
                onCaptureFile(f);
                onClose();
              }
              e.target.value = '';
            }}
          />

          <div
            className="ab-camera-stage"
            onClick={(e) => {
              if (capturedUrl || camState !== 'live') return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
              applyTapFocus(nx, ny);
            }}
          >
            {capturedUrl ? (
              <img src={capturedUrl} alt="Captured photo preview" className="ab-camera-stage__media" />
            ) : camState === 'error' ? (
              <div className="ab-camera-stage__fallback">
                <Camera size={32} color="#64748b" />
                <div className="ab-alert ab-alert--err" style={{ maxWidth: 420, textAlign: 'center' }}>
                  {camError}
                </div>
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="ab-btn ab-btn--secondary ab-btn--sm"
                >
                  <RefreshCw size={13} /> Retry Live Camera
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="ab-camera-stage__media"
                />
                {focusReticle && (
                  <div
                    key={focusReticle.key}
                    className="ab-camera-focus-ring"
                    style={{ left: `${focusReticle.xPct}%`, top: `${focusReticle.yPct}%` }}
                  />
                )}
                {camState === 'live' && (
                  <div className="ab-camera-stage__hint">
                    Tap preview to focus ({focusLabel})
                  </div>
                )}
                {camState === 'starting' && (
                  <div className="ab-camera-stage__overlay">Starting camera preview...</div>
                )}
              </>
            )}
          </div>

          {!capturedUrl && camState === 'live' && (
            <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 8 }}>
              <button
                type="button"
                onClick={() => applyTapFocus(0.5, 0.5)}
                className="ab-btn ab-btn--secondary ab-btn--sm"
                title="Trigger Camera Autofocus at Center"
              >
                <Crosshair size={13} /> Focus ({focusLabel})
              </button>
              {focusDistRange && (
                <label className="ab-row" style={{ flex: 1, minWidth: 160, gap: 8, fontSize: 11.5 }}>
                  <span className="ab-muted" style={{ whiteSpace: 'nowrap' }}>Manual Focus</span>
                  <input
                    type="range"
                    min={focusDistRange.min}
                    max={focusDistRange.max}
                    step={focusDistRange.step}
                    value={focusDistRange.val}
                    onChange={(e) => handleManualFocusChange(Number(e.target.value))}
                    style={{ flex: 1, accentColor: '#34d399' }}
                  />
                </label>
              )}
            </div>
          )}

          <div className="ab-row ab-row--between ab-row--wrap" style={{ gap: 8 }}>
            {!capturedUrl ? (
              <div className="ab-row ab-row--wrap" style={{ gap: 8, width: '100%', justifyContent: 'space-between' }}>
                <div className="ab-row ab-row--wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    disabled={camState !== 'live'}
                    onClick={handleTakePhoto}
                    className="ab-btn ab-btn--emerald"
                  >
                    <Camera size={15} /> Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                    }
                    className="ab-btn ab-btn--secondary"
                    title="Switch Front / Back Camera"
                  >
                    <RefreshCw size={14} /> Flip Camera
                  </button>
                </div>

                <div className="ab-row ab-row--wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => nativeCamInputRef.current?.click()}
                    className="ab-btn ab-btn--soft-emerald"
                    title="Open Phone Native Camera App Directly"
                  >
                    <Smartphone size={14} /> Device Camera App
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="ab-btn ab-btn--secondary"
                  >
                    <ImagePlus size={14} /> Pick Image
                  </button>
                </div>
              </div>
            ) : (
              <div className="ab-row ab-row--between" style={{ width: '100%', gap: 8 }}>
                <button type="button" onClick={handleRetake} className="ab-btn ab-btn--secondary">
                  <RotateCcw size={14} /> Retake
                </button>
                <button type="button" onClick={handleConfirmInsert} className="ab-btn ab-btn--emerald">
                  <Check size={15} /> Insert Photo to Sheet
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
