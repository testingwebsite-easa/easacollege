/**
 * Helpers for parsing, validating, and templating bulk Career/Job Post spreadsheets.
 */

export const CAREER_ALLOWED_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
export const CAREER_ALLOWED_STATUSES = ['Active', 'Closed'];

export const CAREER_TEMPLATE_HEADERS = [
    'Job Title',
    'Department',
    'Location',
    'Employment Type',
    'Salary',
    'Status',
    'Closing Date',
    'Description',
    'Requirements',
    'Responsibilities'
];

const HEADER_ALIAS_MAP = {
    title: 'title',
    jobtitle: 'title',
    position: 'title',
    role: 'title',
    designation: 'title',
    department: 'department',
    dept: 'department',
    location: 'location',
    place: 'location',
    type: 'type',
    employmenttype: 'type',
    jobtype: 'type',
    salary: 'salary',
    pay: 'salary',
    compensation: 'salary',
    status: 'status',
    closingdate: 'closingDate',
    lastdate: 'closingDate',
    deadline: 'closingDate',
    enddate: 'closingDate',
    description: 'description',
    jobdescription: 'description',
    summary: 'description',
    requirements: 'requirements',
    eligibility: 'requirements',
    qualification: 'requirements',
    responsibilities: 'responsibilities',
    keyresponsibilities: 'responsibilities',
    duties: 'responsibilities'
};

const normalizeHeaderKey = (header = '') =>
    String(header || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

const normalizeEmploymentType = (val) => {
    const raw = String(val || '').trim();
    if (!raw) return 'Full-time';
    const compact = raw.toLowerCase().replace(/[^a-z]/g, '');
    if (compact === 'fulltime' || compact === 'regular') return 'Full-time';
    if (compact === 'parttime') return 'Part-time';
    if (compact === 'contract' || compact === 'temporary') return 'Contract';
    if (compact === 'internship' || compact === 'intern') return 'Internship';
    return null;
};

const normalizeCareerStatus = (val) => {
    const raw = String(val || '').trim();
    if (!raw) return 'Active';
    const lower = raw.toLowerCase();
    if (lower === 'active' || lower === 'open' || lower === 'published') return 'Active';
    if (lower === 'closed' || lower === 'inactive') return 'Closed';
    return null;
};

const splitMultiLineOrSemi = (val) => {
    if (Array.isArray(val)) {
        return val.map(v => String(v || '').trim()).filter(Boolean);
    }
    const text = String(val || '').trim();
    if (!text) return [];
    return text
        .split(/[\r\n;|]+/)
        .map(item => item.trim())
        .filter(Boolean);
};

export const normalizeSpreadsheetDate = (val) => {
    if (val === undefined || val === null) return { value: '', valid: true };

    // Excel date serial number (days since 1899-12-30)
    if (typeof val === 'number' && Number.isFinite(val)) {
        if (val <= 0) return { value: '', valid: false };
        const utcDays = Math.floor(val - 25569);
        const dateObj = new Date(utcDays * 86400 * 1000);
        if (Number.isNaN(dateObj.getTime())) return { value: '', valid: false };
        return { value: dateObj.toISOString().split('T')[0], valid: true };
    }

    if (val instanceof Date) {
        if (Number.isNaN(val.getTime())) return { value: '', valid: false };
        return { value: val.toISOString().split('T')[0], valid: true };
    }

    const str = String(val).trim();
    if (!str) return { value: '', valid: true };

    // Handle DD-MM-YYYY or DD/MM/YYYY
    const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
        const [, dd, mm, yyyy] = dmyMatch;
        const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
        const parsed = new Date(`${iso}T00:00:00Z`);
        if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso)) {
            return { value: iso, valid: true };
        }
        return { value: '', valid: false };
    }

    const parsed = new Date(str);
    if (Number.isNaN(parsed.getTime())) return { value: '', valid: false };
    return { value: parsed.toISOString().split('T')[0], valid: true };
};

export const parseCareerSpreadsheetRows = (rawRows = [], defaults = {}) => {
    const defaultDept = defaults.department || 'Computer Science & Engineering';
    const defaultLocation = defaults.location || 'Navakkarai, Coimbatore, Tamil Nadu';
    const defaultSalary = defaults.salary || 'As per AICTE / 7th Pay Norms';

    const parsedRows = (Array.isArray(rawRows) ? rawRows : []).map((raw, idx) => {
        const mapped = {};
        if (raw && typeof raw === 'object') {
            for (const [key, val] of Object.entries(raw)) {
                const canonical = HEADER_ALIAS_MAP[normalizeHeaderKey(key)];
                if (canonical && mapped[canonical] === undefined) {
                    mapped[canonical] = val;
                }
            }
        }

        const errors = [];
        const title = String(mapped.title || '').trim();
        if (!title) {
            errors.push('Missing Job Title');
        }

        const employmentType = normalizeEmploymentType(mapped.type);
        if (!employmentType) {
            errors.push(`Invalid Employment Type "${mapped.type}" (use Full-time, Part-time, Contract, or Internship)`);
        }

        const status = normalizeCareerStatus(mapped.status);
        if (!status) {
            errors.push(`Invalid Status "${mapped.status}" (use Active or Closed)`);
        }

        const parsedDate = normalizeSpreadsheetDate(mapped.closingDate);
        if (!parsedDate.valid) {
            errors.push(`Invalid Closing Date "${mapped.closingDate}"`);
        }

        const normalizedJob = {
            title,
            department: String(mapped.department || '').trim() || defaultDept,
            location: String(mapped.location || '').trim() || defaultLocation,
            type: employmentType || 'Full-time',
            salary: String(mapped.salary || '').trim() || defaultSalary,
            status: status || 'Active',
            closingDate: parsedDate.value || undefined,
            description: String(mapped.description || '').trim(),
            requirements: splitMultiLineOrSemi(mapped.requirements),
            responsibilities: splitMultiLineOrSemi(mapped.responsibilities)
        };

        return {
            rowNumber: idx + 2,
            data: normalizedJob,
            errors,
            isValid: errors.length === 0
        };
    });

    const validJobs = parsedRows.filter(r => r.isValid).map(r => r.data);
    return {
        rows: parsedRows,
        validJobs,
        totalRows: parsedRows.length,
        validCount: validJobs.length,
        invalidCount: parsedRows.length - validJobs.length
    };
};

export const buildCareerTemplateWorkbook = (XLSX) => {
    const sampleRows = [
        {
            'Job Title': 'Assistant Professor - Computer Science & Engineering',
            'Department': 'Computer Science & Engineering',
            'Location': 'Navakkarai, Coimbatore, Tamil Nadu',
            'Employment Type': 'Full-time',
            'Salary': 'As per AICTE / 7th Pay Norms',
            'Status': 'Active',
            'Closing Date': '2026-12-31',
            'Description': 'Teach undergraduate and postgraduate CSE courses and guide student research.',
            'Requirements': 'Ph.D. or M.E./M.Tech in CSE; Strong SCI/Scopus publications; Minimum 2 years teaching experience',
            'Responsibilities': 'Deliver lectures and lab sessions; Mentor student capstone projects; Support NBA/NAAC documentation'
        },
        {
            'Job Title': 'Lab Instructor - Mechanical Engineering',
            'Department': 'Mechanical Engineering',
            'Location': 'Navakkarai, Coimbatore, Tamil Nadu',
            'Employment Type': 'Full-time',
            'Salary': 'Competitive Institutional Scale',
            'Status': 'Active',
            'Closing Date': '2026-12-31',
            'Description': 'Manage CAD/CAM and thermal engineering laboratories.',
            'Requirements': 'Diploma or B.E. in Mechanical Engineering; Hands-on lab maintenance experience',
            'Responsibilities': 'Assist students during lab hours; Maintain lab equipment and safety records'
        }
    ];

    const instructionsRows = [
        { Field: 'Job Title', Required: 'Yes', Notes: 'Position name shown to applicants.' },
        { Field: 'Department', Required: 'No', Notes: 'Defaults to Computer Science & Engineering if blank.' },
        { Field: 'Location', Required: 'No', Notes: 'Defaults to Navakkarai, Coimbatore, Tamil Nadu if blank.' },
        { Field: 'Employment Type', Required: 'No', Notes: 'Full-time, Part-time, Contract, or Internship (default: Full-time).' },
        { Field: 'Salary', Required: 'No', Notes: 'Defaults to As per AICTE / 7th Pay Norms if blank.' },
        { Field: 'Status', Required: 'No', Notes: 'Active or Closed (default: Active).' },
        { Field: 'Closing Date', Required: 'No', Notes: 'Format YYYY-MM-DD (or Excel date cell).' },
        { Field: 'Description', Required: 'No', Notes: 'Short overview of the role.' },
        { Field: 'Requirements', Required: 'No', Notes: 'Separate multiple bullet points with semicolon (;) or new lines.' },
        { Field: 'Responsibilities', Required: 'No', Notes: 'Separate multiple bullet points with semicolon (;) or new lines.' }
    ];

    const workbook = XLSX.utils.book_new();
    const sheetJobs = XLSX.utils.json_to_sheet(sampleRows, { header: CAREER_TEMPLATE_HEADERS });
    const sheetGuide = XLSX.utils.json_to_sheet(instructionsRows);
    XLSX.utils.book_append_sheet(workbook, sheetJobs, 'Job_Openings');
    XLSX.utils.book_append_sheet(workbook, sheetGuide, 'Instructions');
    return workbook;
};
