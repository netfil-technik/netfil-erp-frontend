import React from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import Button from '../../components/ui/Button';
import { CERTIFICATE_TYPES, CERTIFICATE_TYPE_BY_SLUG } from '../../constants/certificateTypes';
import { Award, Clock } from 'lucide-react';

const CertificateTypePlaceholder = () => {
  const { typeSlug } = useParams();
  const typeMeta = CERTIFICATE_TYPE_BY_SLUG.get(typeSlug) || null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Certificates — ${typeMeta?.label || 'Certificate Module'}`}
        subtitle="Extensible certificate registry — scheduled for a future implementation phase"
        actions={
          <Link to="/certificates/pre-test">
            <Button variant="primary" size="sm">
              Go to Pre-Test Certificate
            </Button>
          </Link>
        }
      />

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-2">
        {CERTIFICATE_TYPES.map((t) => (
          <Link
            key={t.code}
            to={t.path}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
              t.slug === typeSlug
                ? 'bg-slate-800 text-white font-semibold'
                : t.isImplemented
                  ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Award size={13} />
            <span>{t.label}</span>
            {!t.isImplemented && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200/80 text-slate-600 font-semibold">
                Planned
              </span>
            )}
          </Link>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto mt-6">
        <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-3">
          <Clock size={22} />
        </div>
        <h3 className="text-base font-bold text-slate-900">
          {typeMeta ? `${typeMeta.label} — Planned for Next Phase` : 'Certificate Type Not Active Yet'}
        </h3>
        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
          Phase 1 activates <strong>Pre-Test Certificate</strong> for completed Work Order Filter items.
          {typeMeta?.eligibleProductTypes?.length > 0 && (
            <> Eligible product types reserved for this tab: <span className="font-mono font-semibold">{typeMeta.eligibleProductTypes.join(', ')}</span>.</>
          )}
        </p>
        <div className="mt-5">
          <Link to="/certificates/pre-test">
            <Button variant="primary" size="sm">
              Open Pre-Test Certificate
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default CertificateTypePlaceholder;
