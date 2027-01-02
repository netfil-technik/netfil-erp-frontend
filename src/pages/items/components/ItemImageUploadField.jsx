import React from 'react';
import Button from '../../../components/ui/Button';
import { FormField } from '../../../components/ui/FormField';
import { UploadCloud, Eye, RefreshCw, Trash2, Image as ImageIcon } from 'lucide-react';

/**
 * Reusable Item / Product Photo upload & preview control.
 */
const ItemImageUploadField = ({
  imageUrl = '',
  uploadingImage = false,
  imageError = '',
  submitting = false,
  fileInputRef,
  onFileChange,
  onRemoveImage,
  onOpenPreview,
}) => {
  return (
    <div className="pt-2 border-t border-slate-100">
      <FormField label="Product Photo (Optional)" helperText="Item photo or catalog visual.">
        <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 p-2 rounded-lg">
          {imageUrl ? (
            <div className="relative group w-10 h-10 rounded border border-slate-300 overflow-hidden bg-white shrink-0">
              <img src={imageUrl} alt="Item" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={onOpenPreview}
                className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white"
                title="View photo"
              >
                <Eye size={12} />
              </button>
            </div>
          ) : (
            <div className="w-10 h-10 rounded border border-dashed border-slate-300 flex items-center justify-center text-slate-400 shrink-0">
              <ImageIcon size={16} />
            </div>
          )}

          <input
            type="file"
            ref={fileInputRef}
            onChange={onFileChange}
            accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
            className="hidden"
          />

          <div className="flex items-center gap-1.5 flex-1">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              icon={uploadingImage ? RefreshCw : (imageUrl ? RefreshCw : UploadCloud)}
              disabled={uploadingImage || submitting}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingImage ? '...' : imageUrl ? 'Change' : 'Upload'}
            </Button>
            {imageUrl && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-red-600 hover:bg-red-50"
                icon={Trash2}
                disabled={uploadingImage || submitting}
                onClick={onRemoveImage}
              />
            )}
          </div>
        </div>
        {imageError && <span className="text-[10px] text-red-600 mt-1 block">{imageError}</span>}
      </FormField>
    </div>
  );
};

export default ItemImageUploadField;
