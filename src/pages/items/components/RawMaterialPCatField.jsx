import React from 'react';
import Button from '../../../components/ui/Button';
import { FormField } from '../../../components/ui/FormField';
import { FileText, Eye, UploadCloud } from 'lucide-react';

/**
 * Reusable Raw Material P-Cat (PDF) upload field.
 * Holds validated PDF File locally and defers upload until Item / Raw Material save.
 */
const RawMaterialPCatField = ({
  isEditMode = false,
  existingPCatUrl = '',
  formData = {},
  pendingPCatFile = null,
  pendingPCatPreviewUrl = '',
  pCatError = '',
  submitting = false,
  fileInputRef,
  onFileChange,
  onPreviewPdf,
}) => {
  const hasDocument = Boolean(pendingPCatFile || formData.pCatUrl);
  const displayName = pendingPCatFile?.name || formData.pCatFileName || 'P-Cat Document.pdf';
  const statusHint = pendingPCatFile
    ? 'Selected & Ready (Uploads on Save)'
    : 'PDF Uploaded & Linked';
  const previewTarget = pendingPCatPreviewUrl || formData.pCatUrl || '';

  return (
    <div className="pt-2 border-t border-slate-100">
      <FormField
        label="P-Cat (PDF)"
        required={!isEditMode || Boolean(existingPCatUrl)}
        fullWidth
        helperText={
          isEditMode
            ? 'Select a replacement PDF (uploaded on Save) or leave unchanged to keep the existing P-Cat document.'
            : 'Select a valid PDF document (Max 15 MB). Uploaded when you save the Raw Material.'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 p-2.5 rounded-lg">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-9 h-9 rounded border flex items-center justify-center shrink-0 ${
                hasDocument
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-white border-dashed border-slate-300 text-slate-400'
              }`}
            >
              <FileText size={16} />
            </div>
            <div className="min-w-0">
              {hasDocument ? (
                <>
                  <div className="text-xs font-semibold text-slate-800 truncate max-w-[280px]">
                    {displayName}
                  </div>
                  <div className="text-[10.5px] text-emerald-700 font-medium">
                    {statusHint}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500 italic">
                  No P-Cat PDF document selected yet
                </div>
              )}
            </div>
          </div>

          <input
            type="file"
            name="pCatFile"
            aria-label="P-Cat (PDF)"
            ref={fileInputRef}
            onChange={onFileChange}
            accept="application/pdf,.pdf"
            className="hidden"
          />

          <div className="flex items-center gap-2 shrink-0">
            {previewTarget && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                icon={Eye}
                disabled={submitting}
                onClick={() => onPreviewPdf(previewTarget)}
              >
                View PDF
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="xs"
              icon={UploadCloud}
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
            >
              {hasDocument ? 'Replace PDF' : 'Upload P-Cat (PDF)'}
            </Button>
          </div>
        </div>
        {pCatError && (
          <span className="text-[11px] font-medium text-red-600 mt-1 block">
            {pCatError}
          </span>
        )}
      </FormField>
    </div>
  );
};

export default RawMaterialPCatField;
