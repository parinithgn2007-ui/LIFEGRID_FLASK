import React, { useState } from 'react';
import { CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react';
import { FlaskApiError, lifegridFlaskApi } from '../services/lifegridApi';
import { ApiConfig, MediaAsset, MediaCategory } from '../types/lifegrid';

interface MediaUploadControlProps {
  apiConfig: ApiConfig;
  category: MediaCategory;
  entityType?: string;
  entityId?: string;
  existingAssetId?: string | null;
  isSensitive?: boolean;
  allowSensitiveToggle?: boolean;
  disabled?: boolean;
  uploadLabel?: string;
  replaceLabel?: string;
  onUploaded: (asset: MediaAsset) => void | Promise<void>;
  onDeleted?: () => void | Promise<void>;
  onDemoFileSelected?: (file: File) => void;
}

export const MediaUploadControl: React.FC<MediaUploadControlProps> = ({
  apiConfig,
  category,
  entityType,
  entityId,
  existingAssetId,
  isSensitive = false,
  allowSensitiveToggle = false,
  disabled = false,
  uploadLabel = 'Upload Photo',
  replaceLabel = 'Replace Photo',
  onUploaded,
  onDeleted,
  onDemoFileSelected,
}) => {
  const [sensitiveChecked, setSensitiveChecked] = useState(isSensitive);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Image must be 5 MB or smaller.');
      return;
    }

    if (apiConfig.mode === 'demo') {
      if (onDemoFileSelected) {
        onDemoFileSelected(file);
        setStatusMessage('Attached locally (Demonstration Mode).');
      }
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      let asset: MediaAsset;
      let replaced = false;
      if (existingAssetId) {
        try {
          asset = await lifegridFlaskApi.media.replace(apiConfig, existingAssetId, {
            file,
            isSensitive: sensitiveChecked,
            onProgress: (pct) => setProgress(pct),
          });
          replaced = true;
        } catch (replaceErr) {
          if (replaceErr instanceof FlaskApiError && replaceErr.status === 404) {
            asset = await lifegridFlaskApi.media.upload(apiConfig, {
              file,
              category,
              entityType,
              entityId,
              isSensitive: sensitiveChecked,
              onProgress: (pct) => setProgress(pct),
            });
          } else {
            throw replaceErr;
          }
        }
      } else {
        asset = await lifegridFlaskApi.media.upload(apiConfig, {
          file,
          category,
          entityType,
          entityId,
          isSensitive: sensitiveChecked,
          onProgress: (pct) => setProgress(pct),
        });
      }
      setProgress(100);
      await onUploaded(asset);
      setStatusMessage(
        replaced ? 'Image replaced on Cloudinary.' : 'Image uploaded to Cloudinary.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Image upload failed.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!existingAssetId || apiConfig.mode === 'demo') return;
    setErrorMessage(null);
    setStatusMessage(null);
    setUploading(true);
    try {
      await lifegridFlaskApi.media.remove(apiConfig, existingAssetId);
      await onDeleted?.();
      setStatusMessage('Image removed.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to delete image.'
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2 text-xs">
      {allowSensitiveToggle && (
        <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={sensitiveChecked}
            onChange={(e) => setSensitiveChecked(e.target.checked)}
            disabled={uploading || disabled}
            className="accent-teal-700"
          />
          <span>Restrict as sensitive incident photo (owner, assigned unit & admin only)</span>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-100 ${
            uploading || disabled ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
          }`}
        >
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" aria-hidden="true" />
          ) : (
            <Upload className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
          )}
          <span>{existingAssetId ? replaceLabel : uploadLabel}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            disabled={uploading || disabled}
            className="hidden"
          />
        </label>

        {existingAssetId && onDeleted && apiConfig.mode === 'live_flask' && (
          <button
            type="button"
            disabled={uploading || disabled}
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-medium border border-red-200 text-red-700 rounded-md hover:bg-red-50 disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Delete
          </button>
        )}
      </div>

      {uploading && (
        <div className="space-y-1">
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 tabular-nums">Uploading... {progress}%</p>
        </div>
      )}

      {statusMessage && !uploading && (
        <p className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          {statusMessage}
        </p>
      )}

      {errorMessage && (
        <p className="text-xs font-medium text-red-700">{errorMessage}</p>
      )}
    </div>
  );
};
