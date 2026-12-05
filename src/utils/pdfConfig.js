export const PDF_BASE_PATH = '/assets';
export const NAAC_PDF_BASE_PATH = `${PDF_BASE_PATH}/naac`;
export const AICTE_EOA_PDF_BASE_PATH = `${PDF_BASE_PATH}/aicte-eoa`;

const buildPdfUrl = (basePath, relativePath) => {
    const cleanRelative = String(relativePath || '').replace(/^\/+/, '');
    return cleanRelative ? encodeURI(`${basePath}/${cleanRelative}`) : basePath;
};

export const getNaacPdfUrl = (relativePath) => buildPdfUrl(NAAC_PDF_BASE_PATH, relativePath);
export const getAicteEoaPdfUrl = (relativePath) => buildPdfUrl(AICTE_EOA_PDF_BASE_PATH, relativePath);
export const NAAC_SSR_PDF_URL = getNaacPdfUrl('ssr.pdf');
