import api from './api';

export const sanitizeCertificateFilename = (rawName, fallback = 'Certificate') => {
  const cleaned = String(rawName ?? '')
    .trim()
    .replace(/[/\\:*?"<>|\s]+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
};

export const openCertificatePdf = async (certificateId) => {
  // Open target window synchronously during the click gesture to prevent browser popup blockers
  const popup = typeof window !== 'undefined' && typeof window.open === 'function'
    ? window.open('', '_blank')
    : null;

  try {
    const response = await api.get(`/certificates/${certificateId}/pdf`, {
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = window.URL.createObjectURL(blob);
    if (popup && !popup.closed) {
      popup.location.href = url;
    } else if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank');
    }
    setTimeout(() => window.URL.revokeObjectURL(url), 60000);
  } catch (err) {
    if (popup && !popup.closed && typeof popup.close === 'function') {
      popup.close();
    }
    throw err;
  }
};

export const downloadCertificatePdf = async (certificateId, certificateNumber = 'Certificate') => {
  const response = await api.get(`/certificates/${certificateId}/pdf`, {
    responseType: 'blob',
  });
  const blob = new Blob([response.data], { type: 'application/pdf' });
  const url = window.URL.createObjectURL(blob);
  const safeBase = sanitizeCertificateFilename(certificateNumber, 'Certificate');
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeBase}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => window.URL.revokeObjectURL(url), 60000);
};
