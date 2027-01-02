import React from 'react';
import EmptyState from './EmptyState';
import Alert from './Alert';
import Button from './Button';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const DataTable = ({
  columns = [],
  data = [],
  loading = false,
  fetching = false,
  error = '',
  onRetry = null,
  keyField = '_id',
  emptyTitle = 'No data available',
  emptyDescription = 'There are no records to display.',
  pagination = null,
  className = '',
}) => {
  if (error) {
    return (
      <Alert type="danger" message={error}>
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry} style={{ marginTop: '8px' }}>
            Retry Loading
          </Button>
        )}
      </Alert>
    );
  }

  return (
    <div className={`relative overflow-x-auto border border-slate-200 rounded-md bg-white ${className}`}>
      {fetching && data && data.length > 0 && (
        <div className="px-3 py-1 bg-blue-50 border-b border-blue-100 text-[11px] text-blue-700 font-medium flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          Updating records...
        </div>
      )}
      {loading && (!data || data.length === 0) ? (
        <div className="flex flex-col items-center justify-center py-10 gap-2">
          <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-slate-500 text-xs">Loading data...</span>
        </div>
      ) : !data || data.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          <table className={`w-full border-collapse text-left text-xs transition-opacity ${fetching ? 'opacity-70' : 'opacity-100'}`}>
            <thead>
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key || col.header}
                    className={`bg-slate-50 text-slate-700 font-semibold px-3 py-2.5 border-b border-slate-200 text-[11px] uppercase tracking-wider whitespace-nowrap ${col.headerClassName || ''}`}
                    style={{
                      textAlign: col.align || 'left',
                      width: col.width || 'auto',
                      minWidth: col.minWidth || col.width || undefined,
                      maxWidth: col.maxWidth || undefined,
                    }}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row, rowIndex) => {
                const rowKey = row[keyField] || rowIndex;
                return (
                  <tr key={rowKey} className="hover:bg-slate-50 transition-colors">
                    {columns.map((col) => {
                      const colKey = col.key || col.accessor;
                      const cellValue = colKey ? row[colKey] : undefined;
                      const renderedContent = col.render
                        ? col.render(cellValue, row, rowIndex)
                        : col.cell
                        ? col.cell(row, rowIndex)
                        : cellValue !== undefined && cellValue !== null
                        ? String(cellValue)
                        : '—';

                      return (
                        <td
                          key={colKey || col.header}
                          className={`px-3 py-3 border-b border-slate-200 text-slate-800 align-middle ${col.className || ''}`}
                          style={{
                            textAlign: col.align || 'left',
                            width: col.width || 'auto',
                            minWidth: col.minWidth || col.width || undefined,
                            maxWidth: col.maxWidth || undefined,
                          }}
                        >
                          {renderedContent}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination Controls Footer */}
          {pagination && (() => {
            const currentPage = Math.max(1, Number(pagination.currentPage ?? pagination.page) || 1);
            const totalRecords = pagination.totalRecords !== undefined
              ? Number(pagination.totalRecords) || 0
              : (pagination.total !== undefined ? Number(pagination.total) || 0 : data.length);
            const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
            const pageSize = Number(pagination.pageSize ?? pagination.limit) || (totalRecords && totalPages ? Math.ceil(totalRecords / totalPages) : (data.length || 25));
            const startRecord = data.length > 0 ? (currentPage - 1) * pageSize + 1 : 0;
            const endRecord = data.length > 0 ? Math.min(startRecord + data.length - 1, totalRecords) : 0;
            const recordUnit = pagination.recordLabel || 'records';

            return (
              <div className="flex items-center justify-between px-3 py-2.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex-wrap gap-2.5">
                <div>
                  Showing <strong className="font-semibold text-slate-900">{data.length > 0 ? `${startRecord}–${endRecord}` : 0}</strong> of <strong className="font-semibold text-slate-900">{totalRecords}</strong> {recordUnit}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => pagination.onPageChange(currentPage - 1)}
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </Button>

                  <span className="px-2 text-xs font-semibold text-slate-800">
                    Page {currentPage} of {totalPages}
                  </span>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => pagination.onPageChange(currentPage + 1)}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </Button>
                </div>
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
};

export default DataTable;
