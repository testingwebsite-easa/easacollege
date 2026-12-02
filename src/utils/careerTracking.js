import API_BASE_URL from '../api';

export const CAREER_APPLICATION_STATUSES = [
    'Pending',
    'Shortlisted',
    'Interviewed',
    'Hired',
    'Rejected'
];

export const CAREER_PROGRESS_STEPS = [
    { key: 'Pending', label: 'Application Submitted', subtitle: 'Received by HR Team' },
    { key: 'Shortlisted', label: 'Shortlisted', subtitle: 'Profile Selected for Review' },
    { key: 'Interviewed', label: 'Interviewed', subtitle: 'Panel Evaluation Stage' },
    { key: 'Final', label: 'Final Decision', subtitle: 'Selection Outcome' }
];

/**
 * Resolve visual styling metadata for a job application status.
 */
export function getCareerStatusMeta(status = 'Pending', isDark = false) {
    const normalized = String(status || 'Pending').trim();
    switch (normalized) {
        case 'Shortlisted':
            return {
                label: 'Shortlisted',
                stepIndex: 1,
                bg: isDark ? 'rgba(59, 130, 246, 0.16)' : 'rgba(59, 130, 246, 0.12)',
                border: isDark ? 'rgba(96, 165, 250, 0.35)' : 'rgba(59, 130, 246, 0.3)',
                color: isDark ? '#93c5fd' : '#1d4ed8'
            };
        case 'Interviewed':
            return {
                label: 'Interviewed',
                stepIndex: 2,
                bg: isDark ? 'rgba(139, 92, 246, 0.18)' : 'rgba(124, 58, 237, 0.12)',
                border: isDark ? 'rgba(167, 139, 250, 0.35)' : 'rgba(124, 58, 237, 0.3)',
                color: isDark ? '#c4b5fd' : '#6d28d9'
            };
        case 'Hired':
            return {
                label: 'Hired',
                stepIndex: 3,
                bg: isDark ? 'rgba(16, 185, 129, 0.18)' : 'rgba(16, 185, 129, 0.12)',
                border: isDark ? 'rgba(52, 211, 153, 0.35)' : 'rgba(5, 150, 105, 0.3)',
                color: isDark ? '#6ee7b7' : '#047857'
            };
        case 'Rejected':
            return {
                label: 'Not Selected',
                stepIndex: 3,
                bg: isDark ? 'rgba(239, 68, 68, 0.18)' : 'rgba(239, 68, 68, 0.1)',
                border: isDark ? 'rgba(248, 113, 113, 0.35)' : 'rgba(220, 38, 38, 0.25)',
                color: isDark ? '#fca5a5' : '#b91c1c'
            };
        case 'Pending':
        default:
            return {
                label: 'Pending Review',
                stepIndex: 0,
                bg: isDark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.12)',
                border: isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.3)',
                color: isDark ? '#fcd34d' : '#b45309'
            };
    }
}

/**
 * Look up a single job application status strictly by its unique Tracking ID.
 */
export async function fetchCareerTrackingStatus(trackingId) {
    const cleanId = String(trackingId || '').trim().toUpperCase();
    if (!cleanId || cleanId.length < 4) {
        throw new Error('Please enter a valid Tracking ID (at least 4 characters).');
    }

    const res = await fetch(`${API_BASE_URL}/api/job-applications/track/${encodeURIComponent(cleanId)}`, {
        cache: 'no-store'
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.success || !data.application) {
        throw new Error(data.error || data.message || `No application found for Tracking ID "${cleanId}".`);
    }

    return data.application;
}
