import { useState, useCallback } from 'react';
import Cropper, { type Area, type Point } from 'react-easy-crop';
import { GlassModal } from '@/shared/components/GlassModal';
import { Button } from '@/shared/components/Button';
import { getCroppedImageBlob } from '@/features/user-dashboard/utils/cropImage';

interface AvatarCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (blob: Blob) => void;
}

export function AvatarCropModal({ imageSrc, onCancel, onConfirm }: AvatarCropModalProps) {
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const handleCropComplete = useCallback((_area: Area, pixels: Area) => {
    setCroppedAreaPixels(pixels);
  }, []);

  const handleConfirm = async () => {
    if (!croppedAreaPixels) return;
    setProcessing(true);
    setError('');
    try {
      const blob = await getCroppedImageBlob(imageSrc, croppedAreaPixels);
      onConfirm(blob);
    } catch (err) {
      console.error('[AvatarCropModal] crop failed', err);
      setError('Could not process that image. Please try a different photo.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <GlassModal isOpen onClose={onCancel} title="Adjust Your Photo" size="sm">
      <div className="space-y-4">
        <div className="relative w-full h-64 rounded-glass overflow-hidden bg-black">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="round"
            showGrid={false}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={handleCropComplete}
          />
        </div>

        <div>
          <label htmlFor="avatar-zoom" className="block text-body-sm font-medium text-text-secondary mb-1.5">
            Zoom
          </label>
          <input
            id="avatar-zoom"
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="w-full accent-accent"
          />
        </div>

        {error && <p className="text-body-sm text-red-400">{error}</p>}

        <div className="flex gap-2">
          <Button variant="primary" fullWidth onClick={handleConfirm} isLoading={processing}>
            Use Photo
          </Button>
          <Button variant="ghost" fullWidth onClick={onCancel} disabled={processing}>
            Cancel
          </Button>
        </div>
      </div>
    </GlassModal>
  );
}
