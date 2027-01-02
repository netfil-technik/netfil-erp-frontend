import React, { useState } from 'react';
import { useGetQuotationSuggestionsQuery } from '../../features/quotations/quotationsApi';
import Button from '../../components/ui/Button';
import { Lightbulb, History, Check } from 'lucide-react';
import {
  AHU_TYPE_OPTIONS,
  AHU_CONSTRUCTION_TYPE_OPTIONS,
  getOptionLabel,
} from '../ahu/ahuConstants';

const QuotationRateSuggestion = ({
  customerId,
  customerName = '',
  itemId,
  matchType = '',
  ahuCmh = null,
  ahuType = '',
  ahuConstructionType = '',
  onSelectRate,
}) => {
  const [showAll, setShowAll] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);

  const isAhuMode = String(matchType || '').trim().toUpperCase() === 'AHU';
  const parsedCmh = (() => {
    if (ahuCmh === null || ahuCmh === undefined || ahuCmh === '') return null;
    const n = Number(String(ahuCmh).replace(/,/g, '').trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const normAhuType = String(ahuType || '').trim();
  const normConstruction = String(ahuConstructionType || '').trim();

  const missingAhuCriteria = [];
  if (isAhuMode) {
    if (!customerId) missingAhuCriteria.push('Client Name');
    if (parsedCmh === null) missingAhuCriteria.push('CMH');
    if (!normAhuType) missingAhuCriteria.push('Type');
    if (!normConstruction) missingAhuCriteria.push('Construction');
  }

  const shouldSkipQuery = isAhuMode
    ? missingAhuCriteria.length > 0
    : (!customerId || !itemId);

  const { data: suggestionsData, isLoading: loading, error: queryError } = useGetQuotationSuggestionsQuery(
    isAhuMode
      ? {
          customerId,
          itemId: itemId || undefined,
          matchType: 'AHU',
          ahuCmh: parsedCmh,
          ahuType: normAhuType,
          ahuConstructionType: normConstruction,
        }
      : { customerId, itemId },
    { skip: shouldSkipQuery }
  );

  const suggestions = (suggestionsData?.success && Array.isArray(suggestionsData?.data))
    ? suggestionsData.data
    : (Array.isArray(suggestionsData?.data) ? suggestionsData.data : (Array.isArray(suggestionsData) ? suggestionsData : []));

  const error = queryError ? 'Could not load suggestions.' : null;

  if (!isAhuMode && (!customerId || !itemId)) return null;

  const handleUseRate = (rateOrItem, index) => {
    if (isAhuMode || typeof onSelectRate !== 'function') return;
    let rateToApply = rateOrItem;
    if (typeof rateOrItem === 'object' && rateOrItem !== null) {
      rateToApply = rateOrItem.unitRate ?? rateOrItem.unitPrice ?? rateOrItem.rate;
    }
    if (typeof rateToApply === 'string') {
      rateToApply = rateToApply.replace(/[^0-9.-]/g, '');
    }
    const numericRate = Number(rateToApply);
    const finalRate = (!isNaN(numericRate) && isFinite(numericRate)) ? numericRate : 0;

    onSelectRate(finalRate);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric'
    });
  };

  const formatCurrency = (val, curr = 'INR') => {
    const code = String(curr || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
    return Number(val || 0).toLocaleString(code === 'USD' ? 'en-US' : 'en-IN', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
    });
  };

  if (isAhuMode && missingAhuCriteria.length > 0) {
    return (
      <div className="mt-2 bg-amber-50/70 border border-amber-200 rounded-md p-2 text-[10px] text-amber-800">
        Historical AHU rate cross-check requires Client Name, CMH, Type, and Construction. Missing: {missingAhuCriteria.join(', ')}.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="text-[10px] text-slate-400 mt-1 italic animate-pulse">
        {isAhuMode ? 'Checking exact AHU historical quotations...' : 'Loading suggestions...'}
      </div>
    );
  }

  if (error) {
    return <div className="text-[10px] text-red-400 mt-1 italic">{error}</div>;
  }

  if (isAhuMode) {
    if (suggestions.length === 0) {
      const incompleteCount = Number(suggestionsData?.incompleteHistoricalCount || 0);
      const incompleteFields = Array.isArray(suggestionsData?.missingHistoricalFields)
        ? suggestionsData.missingHistoricalFields
        : [];
      return (
        <div className="mt-2 bg-slate-50 border border-slate-200 rounded-md p-2 text-[10px] text-slate-600 space-y-0.5">
          <div className="flex items-center font-medium text-slate-700">
            <History size={11} className="mr-1 text-slate-400 shrink-0" />
            <span>No matching previous quotation</span>
          </div>
          {incompleteCount > 0 && (
            <div className="text-[9px] text-slate-500">
              {incompleteCount} older AHU quote(s) for this client lack saved {incompleteFields.length > 0 ? incompleteFields.join(', ') : 'CMH/Type/Construction'} snapshot fields and were excluded.
            </div>
          )}
        </div>
      );
    }

    const latest = suggestions[0];
    const hasMultiple = suggestions.length > 1;

    return (
      <div className="mt-2 bg-emerald-50/70 border border-emerald-200 rounded-md p-2.5 text-[10px] text-slate-700 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center font-bold text-emerald-900">
            <History size={12} className="mr-1 text-emerald-600 shrink-0" />
            <span>Previous Quotation Rate (Ref)</span>
          </div>
          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold text-[9px]">
            Exact Match
          </span>
        </div>

        <div className="space-y-0.5 text-[10px] leading-snug">
          <div>
            <span className="text-slate-500">Previous Quotation Rate:</span>{' '}
            <span className="font-bold text-slate-900">{formatCurrency(latest.unitRate, latest.currency)}</span>
          </div>
          <div>
            <span className="text-slate-500">Matched Client:</span>{' '}
            <span className="font-medium text-slate-800">{latest.matchedClientName || customerName || '—'}</span>
          </div>
          <div>
            <span className="text-slate-500">CMH:</span>{' '}
            <span className="font-medium text-slate-800">{Number(latest.cmh || 0).toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-slate-500">Type:</span>{' '}
            <span className="font-medium text-slate-800">{getOptionLabel(AHU_TYPE_OPTIONS, latest.ahuType)}</span>
          </div>
          <div>
            <span className="text-slate-500">Construction:</span>{' '}
            <span className="font-medium text-slate-800">{getOptionLabel(AHU_CONSTRUCTION_TYPE_OPTIONS, latest.constructionType)}</span>
          </div>
          <div className="text-[9px] text-slate-500 pt-0.5">
            {latest.quotationNumber} &middot; {formatDate(latest.quotationDate)} &middot; Qty {latest.quantity}
          </div>
        </div>

        {hasMultiple && (
          <div className="pt-1 border-t border-emerald-200/70">
            {!showAll ? (
              <button
                type="button"
                className="text-emerald-700 hover:text-emerald-900 hover:underline flex items-center text-[10px] font-medium"
                onClick={() => setShowAll(true)}
              >
                <History size={10} className="mr-1" /> View all {suggestions.length} exact matches
              </button>
            ) : (
              <div className="space-y-1 max-h-28 overflow-y-auto pr-1 custom-scrollbar">
                {suggestions.map((s, idx) => (
                  <div key={s.quotationId || idx} className="border-b border-emerald-100 pb-1 last:border-0 last:pb-0 text-[9px]">
                    <span className="font-semibold text-slate-800">{s.quotationNumber}</span> &middot; {formatDate(s.quotationDate)} &middot;{' '}
                    <span className="font-bold text-slate-900">{formatCurrency(s.unitRate, s.currency)}</span> (Qty {s.quantity})
                  </div>
                ))}
                <button
                  type="button"
                  className="text-emerald-700 hover:text-emerald-900 hover:underline text-[10px] font-medium"
                  onClick={() => setShowAll(false)}
                >
                  Show latest only
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (suggestions.length === 0) {
    return (
      <div className="text-[10px] text-slate-400 mt-1 italic flex items-center">
        <Lightbulb size={12} className="mr-1" />
        No previous quotation found for this customer and item.
      </div>
    );
  }

  const latest = suggestions[0];
  const hasMultiple = suggestions.length > 1;

  return (
    <div className="mt-2 bg-indigo-50 border border-indigo-100 rounded-md p-2">
      <div className="flex items-center text-[11px] font-bold text-indigo-800 mb-1">
        <Lightbulb size={12} className="mr-1 text-amber-500" />
        Previous Quotations
      </div>
      
      <div className="text-[10px] text-slate-700 space-y-1">
        {!showAll ? (
          <div>
            <div className="flex justify-between items-start">
              <div>
                <span className="font-semibold text-slate-900">Latest:</span><br/>
                {latest.quotationNumber} &middot; {formatDate(latest.quotationDate)}<br/>
                <span className="font-bold text-slate-900">{formatCurrency(latest.unitRate, latest.currency)}</span> / piece &middot; Qty {latest.quantity}
                {latest.lineTotal > 0 && latest.quantity > 1 && (
                  <span className="text-slate-500 text-[9px] block">
                    (Line Total: {formatCurrency(latest.lineTotal, latest.currency)})
                  </span>
                )}
              </div>
              <Button 
                type="button" 
                variant="outline" 
                size="xs" 
                className="text-[10px] py-0.5 px-2 h-auto"
                onClick={() => handleUseRate(latest.unitRate, 0)}
              >
                {copiedIndex === 0 ? <Check size={12} className="text-green-600" /> : 'Use This Rate'}
              </Button>
            </div>
            {hasMultiple && (
              <button 
                type="button"
                className="text-indigo-600 hover:text-indigo-800 hover:underline mt-1 flex items-center"
                onClick={() => setShowAll(true)}
              >
                <History size={10} className="mr-1" /> View all {suggestions.length} previous quotations
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
            {suggestions.map((s, idx) => (
              <div key={s.quotationId || idx} className="flex justify-between items-start border-b border-indigo-100 pb-1 last:border-0 last:pb-0">
                <div>
                  {s.quotationNumber} &middot; {formatDate(s.quotationDate)}<br/>
                  <span className="font-bold text-slate-900">{formatCurrency(s.unitRate, s.currency)}</span> / piece &middot; Qty {s.quantity}
                  {s.lineTotal > 0 && s.quantity > 1 && (
                    <span className="text-slate-500 text-[9px] block">
                      (Line Total: {formatCurrency(s.lineTotal, s.currency)})
                    </span>
                  )}
                </div>
                <Button 
                  type="button" 
                  variant="outline" 
                  size="xs" 
                  className="text-[10px] py-0.5 px-2 h-auto shrink-0 ml-2"
                  onClick={() => handleUseRate(s.unitRate, idx)}
                >
                  {copiedIndex === idx ? <Check size={12} className="text-green-600" /> : 'Use Rate'}
                </Button>
              </div>
            ))}
            <button 
              type="button"
              className="text-indigo-600 hover:text-indigo-800 hover:underline mt-1 w-full text-left"
              onClick={() => setShowAll(false)}
            >
              Show latest only
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default QuotationRateSuggestion;
