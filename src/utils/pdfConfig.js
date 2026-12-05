/**
 * Centralized PDF base path configuration for GoDaddy static hosting (public_html/pdf).
 * Resolves to root-relative paths by default so documents work across apex/www domains
 * and remain same-origin for inline iframe document previews.
 */
const DEFAULT_PDF_BASE_PATH = '/pdf';

const normalizeBasePath = (basePath) => {
    const trimmed = String(basePath || DEFAULT_PDF_BASE_PATH).trim();
    if (!trimmed) return DEFAULT_PDF_BASE_PATH;
    return trimmed.replace(/\/+$/, '');
};

export const PDF_BASE_PATH = normalizeBasePath(import.meta.env?.VITE_PDF_BASE_URL);
export const NAAC_PDF_BASE_PATH = `${PDF_BASE_PATH}/naac`;
export const AICTE_EOA_PDF_BASE_PATH = `${PDF_BASE_PATH}/aicte-eoa`;

const buildPdfUrl = (basePath, relativePath) => {
    const cleanRelative = String(relativePath || '').replace(/^\/+/, '');
    if (!cleanRelative) return basePath;
    return encodeURI(`${basePath}/${cleanRelative}`);
};

/**
 * Build a PDF URL inside GoDaddy public_html/assets/naac.
 * Example: getNaacPdfUrl('criterion-1/1.1.1/1.1.1.pdf') -> '/assets/naac/criterion-1/1.1.1/1.1.1.pdf'
 */
export const getNaacPdfUrl = (relativePath) => buildPdfUrl(NAAC_PDF_BASE_PATH, relativePath);

/**
 * Build a PDF URL inside GoDaddy public_html/assets/aicte-eoa.
 * Example: getAicteEoaPdfUrl('eoa-report-2025-26.pdf') -> '/assets/aicte-eoa/eoa-report-2025-26.pdf'
 */
export const getAicteEoaPdfUrl = (relativePath) => buildPdfUrl(AICTE_EOA_PDF_BASE_PATH, relativePath);

export const NAAC_SSR_PDF_URL = getNaacPdfUrl('ssr.pdf');
