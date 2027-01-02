import React, { useMemo } from 'react';
import { Plus, Trash2, Briefcase } from 'lucide-react';
import Button from '../../../components/ui/Button';
import { Input } from '../../../components/ui/FormField';

export const createEmptyServiceLine = () => ({
  itemType: 'SERVICE',
  description: '',
  unitPrice: 0,
  quantity: 1,
  remarks: '',
});

const ServiceQuotationSection = ({
  serviceItems = [],
  setServiceItems,
  currencySymbol = '₹',
  sanitizeNumberInput = (v) => v,
}) => {
  const serviceSubtotal = useMemo(() => {
    return serviceItems.reduce((sum, it) => {
      const q = Number(it.quantity) || 1;
      const p = Number(it.unitPrice) || 0;
      return sum + q * p;
    }, 0);
  }, [serviceItems]);

  const handleAddServiceLine = () => {
    setServiceItems((prev) => [...prev, createEmptyServiceLine()]);
  };

  const handleRemoveServiceLine = (index) => {
    setServiceItems((prev) => {
      if (prev.length <= 1) {
        return [createEmptyServiceLine()];
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleFieldChange = (index, field, value) => {
    setServiceItems((prev) =>
      prev.map((ln, i) => (i === index ? { ...ln, [field]: value } : ln))
    );
  };

  return (
    <div className="bg-white border border-sky-200 rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-sky-100 pb-2.5">
        <div className="flex items-center space-x-2">
          <Briefcase size={16} className="text-sky-600" />
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider m-0">
            Service Quotation Items
          </h4>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
            {serviceItems.length} Service{serviceItems.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-sky-900 bg-sky-50 px-2.5 py-1 rounded border border-sky-200 font-mono">
            Service Subtotal: {currencySymbol}{serviceSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleAddServiceLine}
            className="text-sky-800 border-sky-300 hover:bg-sky-50"
          >
            <Plus size={14} className="mr-1" /> Add Service
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {serviceItems.map((line, idx) => {
          const lineTotal = (Number(line.quantity) || 1) * (Number(line.unitPrice) || 0);
          return (
            <div
              key={line._id || `service-${idx}`}
              className="p-3.5 border border-slate-200 rounded-xl bg-white shadow-2xs space-y-3"
            >
              <div className="flex justify-between items-center bg-sky-50/70 -mx-3.5 -mt-3.5 px-3.5 py-2 rounded-t-xl border-b border-sky-100">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-100 text-sky-900 border border-sky-200">
                  Service #{idx + 1}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleRemoveServiceLine(idx)}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 text-xs px-2 py-0.5"
                >
                  <Trash2 size={13} className="mr-1" /> Remove
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-8">
                  <label className="form-label text-[11px]">Service Description *</label>
                  <Input
                    type="text"
                    placeholder="e.g. Cleanroom HEPA Integrity Testing & Balancing..."
                    value={line.description}
                    onChange={(e) => handleFieldChange(idx, 'description', e.target.value)}
                    aria-label={`Service ${idx + 1} Description`}
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="form-label text-[11px]">Amount ({currencySymbol}) *</label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Enter service amount"
                    value={line.unitPrice === 0 || line.unitPrice === '0' ? '' : line.unitPrice}
                    onChange={(e) => handleFieldChange(idx, 'unitPrice', sanitizeNumberInput(e.target.value))}
                    aria-label={`Service ${idx + 1} Amount`}
                  />
                </div>
              </div>

              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-end text-xs">
                <span className="font-bold text-sky-950 font-mono">
                  Service Amount: {currencySymbol}{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ServiceQuotationSection;
