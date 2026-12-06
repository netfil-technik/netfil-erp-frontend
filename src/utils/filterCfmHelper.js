export const STANDARD_FLANGE_PROJECTION_MM = 60;

const toPositive = (val) => {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Calculates filter CFM strictly from OUTER dimensions and face velocity in FPM.
 * Supports mm (default), inch/in/inches, and ft/feet, rounded to nearest 10 CFM.
 */
export const calculateOuterFilterCfm = (
  outerWidth,
  outerHeight,
  faceVelocity = 500,
  unit = 'mm'
) => {
  const w = Number(outerWidth);
  const h = Number(outerHeight);
  const fv = Number(faceVelocity);
  if (
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    !Number.isFinite(fv) ||
    w <= 0 ||
    h <= 0 ||
    fv <= 0
  ) {
    return null;
  }

  const u = String(unit || 'mm').trim().toLowerCase();
  let wFt = w / 304.8;
  let hFt = h / 304.8;
  if (u === 'inch' || u === 'in' || u === 'inches') {
    wFt = w / 12;
    hFt = h / 12;
  } else if (u === 'ft' || u === 'feet') {
    wFt = w;
    hFt = h;
  }

  const raw = wFt * hFt * fv;
  const rounded10 = Math.round(raw / 10) * 10;
  return rounded10 === 0 && raw > 0 ? Math.round(raw) : rounded10;
};

/**
 * Resolves effective outer width & height from a dimensions object.
 */
export const resolveOuterFilterSize = (dims = {}, constructionType = 'FLANGE') => {
  const d = dims && typeof dims === 'object' ? dims : {};
  const isFlange =
    String(constructionType || d.constructionType || 'FLANGE')
      .trim()
      .toUpperCase() === 'FLANGE';

  const boxW = toPositive(d.bodyWidth) ?? toPositive(d.width) ?? toPositive(d.innerWidth);
  const boxH = toPositive(d.bodyHeight) ?? toPositive(d.height) ?? toPositive(d.innerHeight);

  if (isFlange) {
    const outerW =
      toPositive(d.overallFlangeWidth) ??
      toPositive(d.flangeWidth) ??
      toPositive(d.overallFlangeBreadth) ??
      toPositive(d.outerWidth) ??
      toPositive(d.overallWidth) ??
      toPositive(d.itemBreadth) ??
      (boxW !== null ? boxW + STANDARD_FLANGE_PROJECTION_MM : null);

    const outerH =
      toPositive(d.overallFlangeHeight) ??
      toPositive(d.flangeHeight) ??
      toPositive(d.overallFlangeLength) ??
      toPositive(d.outerLength) ??
      toPositive(d.overallLength) ??
      toPositive(d.itemLength) ??
      (boxH !== null ? boxH + STANDARD_FLANGE_PROJECTION_MM : null);

    return { outerWidth: outerW, outerHeight: outerH };
  }

  return {
    outerWidth:
      toPositive(d.outerWidth) ??
      toPositive(d.overallWidth) ??
      toPositive(d.itemBreadth) ??
      boxW,
    outerHeight:
      toPositive(d.outerLength) ??
      toPositive(d.overallLength) ??
      toPositive(d.itemLength) ??
      boxH,
  };
};
