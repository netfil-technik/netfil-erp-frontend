export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

/**
 * Normalizes an optional tax identifier (GSTIN / PAN) by trimming and uppercasing.
 */
export const normalizeTaxNumber = (value) => {
  if (value === undefined || value === null) return '';
  return String(value).trim().toUpperCase();
};

/**
 * Validates an optional 15-character Indian GSTIN.
 * Returns null if valid or empty, otherwise an error message string.
 */
export const validateGstNumber = (value) => {
  const normalized = normalizeTaxNumber(value);
  if (!normalized) return null;
  if (!GSTIN_REGEX.test(normalized)) {
    return 'GST Number must be a valid 15-character GSTIN format (e.g. 27AAACA1234A1Z5).';
  }
  return null;
};

/**
 * Validates an optional 10-character Indian PAN Card Number.
 * Returns null if valid or empty, otherwise an error message string.
 */
export const validatePanNumber = (value) => {
  const normalized = normalizeTaxNumber(value);
  if (!normalized) return null;
  if (!PAN_REGEX.test(normalized)) {
    return 'PAN Card Number must be a valid 10-character PAN format (e.g. AAACA1234A).';
  }
  return null;
};
