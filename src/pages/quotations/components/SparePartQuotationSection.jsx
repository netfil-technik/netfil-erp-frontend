import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Wrench, Search, AlertTriangle } from 'lucide-react';
import Button from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/FormField';

export const createEmptySparePartLine = ({ uomId = '', uomCode = '', uomName = '' } = {}) => ({
  itemType: 'SPARE_PART',
  rawMaterial: '',
  itemName: '',
  partCode: '',
  description: '',
  quantity: 1,
  uom: uomId,
  uomCode,
  uomName,
  unitPrice: 0,
  hsnCode: '',
  moc: '',
  itemCategory: '',
  remarks: '',
});

const SparePartQuotationSection = ({
  rawMaterials = [],
  sparePartItems = [],
  setSparePartItems,
  uoms = [],
  currencySymbol = '₹',
  sanitizeNumberInput = (v) => v,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [duplicateCandidate, setDuplicateCandidate] = useState(null);

  const activeRawMaterials = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rawMaterials.filter((it) => {
      if (it.status && String(it.status).toLowerCase() !== 'active') return false;
      if (!q) return true;
      const hay = [it.itemCode, it.itemName, it.description, it.moc, it.hsnCode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rawMaterials, searchTerm]);

  const rawById = useMemo(() => {
    const map = new Map();
    for (const rm of rawMaterials) {
      if (rm?._id) map.set(String(rm._id), rm);
    }
    return map;
  }, [rawMaterials]);

  const defaultUom = useMemo(() => uoms[0] || null, [uoms]);

  const spareSubtotal = useMemo(() => {
    return sparePartItems.reduce((sum, it) => {
      const q = Number(it.quantity) || 0;
      const p = Number(it.unitPrice) || 0;
      return sum + q * p;
    }, 0);
  }, [sparePartItems]);

  const buildPatchFromRawMaterial = (rm) => {
    const uomObj = (typeof rm.salesUom === 'object' && rm.salesUom?._id)
      ? rm.salesUom
      : ((typeof rm.inventoryUom === 'object' && rm.inventoryUom?._id) ? rm.inventoryUom : null);
    const uomId = uomObj?._id || rm.salesUom || rm.inventoryUom || defaultUom?._id || '';
    const matchedUom = uomObj || uoms.find((u) => String(u._id) === String(uomId)) || defaultUom;
    return {
      itemType: 'SPARE_PART',
      rawMaterial: rm._id,
      itemName: rm.itemName || '',
      partCode: rm.itemCode || '',
      description: rm.description || rm.itemName || '',
      uom: uomId,
      uomCode: matchedUom?.uomCode || '',
      uomName: matchedUom?.uomName || '',
      hsnCode: rm.hsnCode || '',
      moc: rm.moc || '',
      itemCategory: rm.itemCategory?._id || rm.itemCategory || '',
      unitPrice: Number(rm.approvedPurchasePrice || rm.purchasePrice || 0),
    };
  };

  const handleQuickAddRawMaterial = (rawMatId, allowDuplicate = false) => {
    if (!rawMatId) return;
    const rm = rawById.get(String(rawMatId));
    if (!rm) return;

    const alreadyIdx = sparePartItems.findIndex(
      (ln) => String(ln.rawMaterial || '') === String(rm._id)
    );
    if (alreadyIdx !== -1 && !allowDuplicate) {
      setDuplicateCandidate({ id: rm._id, label: `${rm.itemCode} — ${rm.itemName}`, existingIdx: alreadyIdx });
      return;
    }

    setDuplicateCandidate(null);
    const patch = buildPatchFromRawMaterial(rm);
    setSparePartItems((prev) => {
      // Replace single completely empty placeholder row if present
      if (
        prev.length === 1 &&
        !prev[0].rawMaterial &&
        !String(prev[0].description || '').trim() &&
        Number(prev[0].unitPrice || 0) === 0
      ) {
        return [{ ...prev[0], ...patch, quantity: prev[0].quantity || 1 }];
      }
      return [...prev, { ...createEmptySparePartLine(), ...patch, quantity: 1 }];
    });
  };

  const handleAddEmptySpareLine = () => {
    setSparePartItems((prev) => [
      ...prev,
      createEmptySparePartLine({
        uomId: defaultUom?._id || '',
        uomCode: defaultUom?.uomCode || '',
        uomName: defaultUom?.uomName || '',
      }),
    ]);
  };

  const handleLineRawSelect = (index, rawMatId) => {
    if (!rawMatId) {
      setSparePartItems((prev) => prev.map((ln, i) => (i === index ? { ...ln, rawMaterial: '', partCode: '', itemName: '' } : ln)));
      return;
    }
    const rm = rawById.get(String(rawMatId));
    if (!rm) return;

    const isDupElsewhere = sparePartItems.some(
      (ln, idx) => idx !== index && String(ln.rawMaterial || '') === String(rm._id)
    );
    if (isDupElsewhere) {
      setDuplicateCandidate({ id: rm._id, label: `${rm.itemCode} — ${rm.itemName}`, existingIdx: index });
    } else {
      setDuplicateCandidate(null);
    }

    const patch = buildPatchFromRawMaterial(rm);
    setSparePartItems((prev) => prev.map((ln, i) => (i === index ? { ...ln, ...patch } : ln)));
  };

  const handleFieldChange = (index, field, value) => {
    setSparePartItems((prev) =>
      prev.map((ln, i) => {
        if (i !== index) return ln;
        if (field === 'uom') {
          const uObj = uoms.find((u) => String(u._id) === String(value));
          return {
            ...ln,
            uom: value,
            uomCode: uObj?.uomCode || ln.uomCode || '',
            uomName: uObj?.uomName || ln.uomName || '',
          };
        }
        return { ...ln, [field]: value };
      })
    );
  };

  const handleRemoveLine = (index) => {
    setSparePartItems((prev) => {
      if (prev.length <= 1) {
        return [
          createEmptySparePartLine({
            uomId: defaultUom?._id || '',
            uomCode: defaultUom?.uomCode || '',
            uomName: defaultUom?.uomName || '',
          }),
        ];
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  return (
    <div className="bg-white border border-amber-200 rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-amber-100 pb-2.5">
        <div className="flex items-center space-x-2">
          <Wrench size={16} className="text-amber-600" />
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider m-0">
            Spare Part Quotation Items (Raw Material Catalog)
          </h4>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
            {sparePartItems.length} Item{sparePartItems.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-amber-900 bg-amber-50 px-2.5 py-1 rounded border border-amber-200 font-mono">
            Spare Subtotal: {currencySymbol}{spareSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={handleAddEmptySpareLine}
            className="text-amber-800 border-amber-300 hover:bg-amber-50"
          >
            <Plus size={14} className="mr-1" /> Add Spare Part
          </Button>
        </div>
      </div>

      {/* Quick Raw Material Search & Add Bar */}
      <div className="bg-amber-50/50 border border-amber-200/80 rounded-lg p-3 space-y-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-center">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search Raw Material by code, name, MOC, HSN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 text-xs bg-white"
              aria-label="Search Spare Part Raw Materials"
            />
          </div>
          <Select
            value=""
            onChange={(e) => {
              if (e.target.value) handleQuickAddRawMaterial(e.target.value, false);
            }}
            className="text-xs bg-white"
            aria-label="Quick Add Raw Material Spare Part"
          >
            <option value="">
              + Quick Add from Raw Material Catalog ({activeRawMaterials.length} matching)...
            </option>
            {activeRawMaterials.map((rm) => (
              <option key={rm._id} value={rm._id}>
                {rm.itemCode} — {rm.itemName}{rm.moc ? ` (${rm.moc})` : ''}
              </option>
            ))}
          </Select>
        </div>

        {duplicateCandidate && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-100/80 border border-amber-300 rounded px-3 py-1.5 text-xs text-amber-950">
            <div className="flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-700 shrink-0" />
              <span>
                <strong>{duplicateCandidate.label}</strong> is already added in Spare Part items.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleQuickAddRawMaterial(duplicateCandidate.id, true)}
                className="px-2 py-0.5 rounded bg-amber-700 text-white text-[11px] font-semibold hover:bg-amber-800"
              >
                Add Duplicate Line
              </button>
              <button
                type="button"
                onClick={() => setDuplicateCandidate(null)}
                className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[11px] text-amber-900 hover:bg-amber-50"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Spare Part Line Cards */}
      <div className="flex flex-col gap-3">
        {sparePartItems.map((line, idx) => {
          const matchedDoc = line.rawMaterial ? rawById.get(String(line.rawMaterial)) : null;
          const isHistoricalInactive = Boolean(line.rawMaterial && matchedDoc && matchedDoc.status && matchedDoc.status !== 'active');
          const lineTotal = (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0);

          return (
            <div
              key={line._id || `spare-${idx}`}
              className="p-3.5 border border-slate-200 rounded-xl bg-white shadow-2xs space-y-3"
            >
              <div className="flex flex-wrap justify-between items-center gap-2 bg-amber-50/60 -mx-3.5 -mt-3.5 px-3.5 py-2 rounded-t-xl border-b border-amber-100">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-200">
                    Spare #{idx + 1}
                  </span>
                  {line.partCode && (
                    <span className="text-[11px] font-mono font-semibold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {line.partCode}
                    </span>
                  )}
                  {line.moc && (
                    <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                      MOC: {line.moc}
                    </span>
                  )}
                  {isHistoricalInactive && (
                    <span className="text-[10px] font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                      Historical Inactive Item
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleRemoveLine(idx)}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 text-xs px-2 py-0.5"
                >
                  <Trash2 size={13} className="mr-1" /> Remove
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5">
                  <label className="form-label text-[11px]">Raw Material Item *</label>
                  <Select
                    value={line.rawMaterial || ''}
                    onChange={(e) => handleLineRawSelect(idx, e.target.value)}
                    aria-label={`Spare Part ${idx + 1} Raw Material`}
                  >
                    <option value="">-- Select Raw Material --</option>
                    {isHistoricalInactive && matchedDoc && (
                      <option value={matchedDoc._id}>
                        {matchedDoc.itemCode} — {matchedDoc.itemName} (Inactive)
                      </option>
                    )}
                    {!matchedDoc && line.rawMaterial && (
                      <option value={line.rawMaterial}>
                        {line.partCode ? `${line.partCode} — ` : ''}{line.itemName || line.description || 'Selected Raw Material'}
                      </option>
                    )}
                    {activeRawMaterials.map((rm) => (
                      <option key={rm._id} value={rm._id}>
                        {rm.itemCode} — {rm.itemName}{rm.moc ? ` (${rm.moc})` : ''}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-7">
                  <label className="form-label text-[11px]">Spare Part Description *</label>
                  <Input
                    type="text"
                    placeholder="Item name / specification description..."
                    value={line.description}
                    onChange={(e) => handleFieldChange(idx, 'description', e.target.value)}
                    aria-label={`Spare Part ${idx + 1} Description`}
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="form-label text-[11px]">Quantity *</label>
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    value={line.quantity === '' ? '' : line.quantity}
                    onChange={(e) => handleFieldChange(idx, 'quantity', sanitizeNumberInput(e.target.value))}
                    aria-label={`Spare Part ${idx + 1} Quantity`}
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="form-label text-[11px]">UOM</label>
                  <Select
                    value={line.uom || ''}
                    onChange={(e) => handleFieldChange(idx, 'uom', e.target.value)}
                    aria-label={`Spare Part ${idx + 1} UOM`}
                  >
                    <option value="">Select UOM</option>
                    {uoms.map((u) => (
                      <option key={u._id} value={u._id}>
                        {u.uomCode} - {u.uomName}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="md:col-span-3">
                  <label className="form-label text-[11px]">Unit Price ({currencySymbol}) *</label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Enter unit price"
                    value={line.unitPrice === 0 || line.unitPrice === '0' ? '' : line.unitPrice}
                    onChange={(e) => handleFieldChange(idx, 'unitPrice', sanitizeNumberInput(e.target.value))}
                    aria-label={`Spare Part ${idx + 1} Unit Price`}
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="form-label text-[11px]">HSN Code</label>
                  <Input
                    type="text"
                    placeholder="HSN"
                    value={line.hsnCode || ''}
                    onChange={(e) => handleFieldChange(idx, 'hsnCode', e.target.value)}
                  />
                </div>
              </div>

              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-500">
                  {line.uomCode ? `Unit: ${line.uomCode}` : ''}
                </span>
                <span className="font-bold text-amber-950 font-mono">
                  Line Total: {currencySymbol}{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SparePartQuotationSection;
