import API_BASE_URL from '../api';

export const USER_ROLE_OPTIONS = [
    { value: 'admin', label: 'Admin' },
    { value: 'superadmin', label: 'Super Admin' },
    { value: 'hod', label: 'HOD (Head of Department)' },
    { value: 'coe', label: 'COE (Controller of Examinations)' },
    { value: 'staff', label: 'Staff' },
    { value: 'student', label: 'Student' }
];

export const AVAILABLE_LOGIN_PORTALS = [
    {
        id: 'master_admin',
        name: 'Central Admin Dashboard',
        routes: '/admin, /admin/login',
        allowedRoles: ['admin', 'superadmin'],
        description: 'Full campus CMS, departments, content, and single-page user credentials'
    },
    {
        id: 'syllabus_admin',
        name: 'UG / PG Syllabus Admin',
        routes: '/admin/syllabus, /admin/syllabus/pg, /pg-login',
        allowedRoles: ['admin', 'superadmin'],
        description: 'Manage regulations, curriculum, and Freeze/Open locks across programmes'
    },
    {
        id: 'admissions_admin',
        name: 'Admissions & Enquiries',
        routes: '/admin/admissions, /admin/enquiries',
        allowedRoles: ['admin', 'superadmin'],
        description: 'Review student admission records, enquiries, and status tracking'
    },
    {
        id: 'careers_admin',
        name: 'Careers & Applications',
        routes: '/admin/applications',
        allowedRoles: ['admin', 'superadmin'],
        description: 'Publish openings, shortlist candidates, and update applicant Tracking IDs'
    },
    {
        id: 'coe_certificates',
        name: 'COE Certificate Collection',
        routes: '/admin/certificates, /coe/certificate-report',
        allowedRoles: ['coe', 'admin', 'superadmin'],
        description: 'Process certificate collection requests and collection status'
    },
    {
        id: 'dept_portal',
        name: 'HOD / Staff / Student Portal',
        routes: '/login, /dashboard, /syllabus-dashboard',
        allowedRoles: ['hod', 'staff', 'student'],
        description: 'Department-level syllabus management and faculty/student access'
    }
];

/**
 * Resolve which login portal(s) a given user account accesses.
 */
export function resolveUserPortalInfo(user = {}) {
    const portalKey = String(user.portalKey || '').toLowerCase();
    const role = String(user.role || '').toLowerCase();
    const uname = String(user.username || '').toLowerCase();

    if (portalKey === 'master_admin' || role === 'superadmin' || uname === 'easaadmin') {
        return { label: 'Master Admin (All Portals)', routes: '/admin • /admin/admissions • /admin/applications • /admin/syllabus • /admin/certificates' };
    }
    if (portalKey === 'pg_admin' || uname === 'pgadmin') {
        return { label: 'PG Syllabus Admin', routes: '/pg-login → /admin/syllabus?level=PG' };
    }
    if (portalKey === 'coe_marksheet' || role === 'coe') {
        return { label: 'COE Certificate Admin', routes: '/admin/certificates' };
    }
    if (role === 'admin') {
        return { label: 'College Admin Portals', routes: '/admin • /admin/syllabus • /admin/admissions • /admin/applications' };
    }
    if (role === 'hod') {
        return { label: 'Department HOD Portal', routes: '/login → /dashboard' };
    }
    if (role === 'staff') {
        return { label: 'Faculty / Staff Portal', routes: '/login → /dashboard' };
    }
    return { label: 'Student Portal', routes: '/login → /dashboard' };
}

/**
 * Resolve the active admin JWT from explicit props or localStorage.
 */
export function getStoredAdminToken(explicitToken = '') {
    if (explicitToken) return explicitToken;
    if (typeof window === 'undefined') return '';
    return (
        localStorage.getItem('admin_token') ||
        localStorage.getItem('authToken') ||
        localStorage.getItem('token') ||
        ''
    );
}

/**
 * Decode current user identity (id, username) from a JWT token or stored user profile.
 */
export function getCurrentAdminIdentity(explicitToken = '', explicitUser = null) {
    if (explicitUser && (explicitUser._id || explicitUser.id || explicitUser.username)) {
        return {
            id: String(explicitUser._id || explicitUser.id || ''),
            username: String(explicitUser.username || '')
        };
    }

    const token = getStoredAdminToken(explicitToken);
    if (!token || !token.includes('.')) {
        return { id: '', username: '' };
    }

    try {
        const base64Payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(base64Payload));
        return {
            id: String(payload.userId || payload.id || ''),
            username: String(payload.username || '')
        };
    } catch {
        return { id: '', username: '' };
    }
}

/**
 * Filter users by free-text search query, role selection, and optional portal ID.
 */
export function filterUsersList(usersList = [], { search = '', roleFilter = 'all', portalFilter = 'all' } = {}) {
    const query = String(search || '').trim().toLowerCase();
    const normalizedRole = String(roleFilter || 'all').trim().toLowerCase();
    const portalObj = portalFilter !== 'all'
        ? AVAILABLE_LOGIN_PORTALS.find(p => p.id === portalFilter)
        : null;

    return (Array.isArray(usersList) ? usersList : []).filter((u) => {
        const userRole = String(u.role || '').toLowerCase();
        if (normalizedRole !== 'all' && userRole !== normalizedRole) {
            return false;
        }
        if (portalObj && !portalObj.allowedRoles.includes(userRole)) {
            return false;
        }
        if (!query) return true;
        const portalMeta = resolveUserPortalInfo(u);
        const haystack = [
            u.username,
            u.name,
            u.email,
            u.department,
            u.role,
            portalMeta.label,
            portalMeta.routes
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        return haystack.includes(query);
    });
}

/**
 * Compute target user accounts matching the bulk-password scope and exclusion flag.
 */
export function getBulkTargetUsers(
    usersList = [],
    { scope = 'all', role = 'student', selectedIds = [], excludeCurrentUser = false, currentIdentity = {} } = {}
) {
    const list = Array.isArray(usersList) ? usersList : [];
    const currentId = String(currentIdentity?.id || '');
    const currentUsername = String(currentIdentity?.username || '').toLowerCase();
    const selectedSet = new Set((selectedIds || []).map(String));

    return list.filter((u) => {
        const uid = String(u._id || u.id || '');
        const uname = String(u.username || '').toLowerCase();

        if (excludeCurrentUser) {
            if ((currentId && uid === currentId) || (currentUsername && uname === currentUsername)) {
                return false;
            }
        }

        if (scope === 'selected') {
            return selectedSet.has(uid);
        }
        if (scope === 'role') {
            return String(u.role || '').toLowerCase() === String(role || '').toLowerCase();
        }
        return true;
    });
}

/**
 * Initialize an inline editing draft map keyed by user _id.
 */
export function buildUserDrafts(usersList = []) {
    const map = {};
    for (const u of (Array.isArray(usersList) ? usersList : [])) {
        if (!u || !u._id) continue;
        map[u._id] = {
            username: u.username || '',
            email: u.email || '',
            name: u.name || '',
            role: u.role || 'student',
            department: u.department || '',
            isApproved: u.isApproved !== false,
            password: ''
        };
    }
    return map;
}

/**
 * Extract the diff for a single user row, returning null if unmodified.
 */
export function getSingleRowDiff(user, draft) {
    if (!user || !draft) return null;
    const changes = {};
    let dirty = false;

    const cleanUsername = String(draft.username || '').trim();
    if (cleanUsername !== String(user.username || '')) {
        changes.username = cleanUsername;
        dirty = true;
    }
    const cleanEmail = String(draft.email || '').trim();
    if (cleanEmail !== String(user.email || '')) {
        changes.email = cleanEmail;
        dirty = true;
    }
    const cleanName = String(draft.name || '').trim();
    if (cleanName !== String(user.name || '')) {
        changes.name = cleanName;
        dirty = true;
    }
    if (String(draft.role || '') !== String(user.role || '')) {
        changes.role = draft.role;
        dirty = true;
    }
    const cleanDept = String(draft.department || '').trim();
    if (cleanDept !== String(user.department || '')) {
        changes.department = cleanDept;
        dirty = true;
    }
    if (Boolean(draft.isApproved) !== (user.isApproved !== false)) {
        changes.isApproved = Boolean(draft.isApproved);
        dirty = true;
    }
    if (draft.password && String(draft.password).trim() !== '') {
        changes.password = String(draft.password);
        dirty = true;
    }

    return dirty ? { _id: user._id, ...changes } : null;
}

/**
 * Collect all modified row update payloads across the inline user grid.
 */
export function getModifiedUserUpdates(usersList = [], draftsMap = {}) {
    const updates = [];
    for (const u of (Array.isArray(usersList) ? usersList : [])) {
        const diff = getSingleRowDiff(u, draftsMap[u._id]);
        if (diff) updates.push(diff);
    }
    return updates;
}

async function sendAdminJsonRequest(path, { method = 'POST', body, token } = {}) {
    const activeToken = getStoredAdminToken(token);
    const headers = { 'Content-Type': 'application/json' };
    if (activeToken) {
        headers.Authorization = `Bearer ${activeToken}`;
    }

    const res = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.error || data.message || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
    }
    return data;
}

/**
 * Create a new user account via the admin API.
 */
export function createUserAccount(payload, explicitToken = '') {
    return sendAdminJsonRequest('/api/users', {
        method: 'POST',
        body: payload,
        token: explicitToken
    });
}

/**
 * Update a user's profile fields and/or password via the admin API.
 */
export function updateUserAccount(userId, payload, explicitToken = '') {
    return sendAdminJsonRequest(`/api/users/${userId}`, {
        method: 'PUT',
        body: payload,
        token: explicitToken
    });
}

/**
 * Save inline edits (username, password, role, department, email, status) for multiple users at once.
 */
export function saveBulkUserChanges(updates, explicitToken = '') {
    if (!Array.isArray(updates) || updates.length === 0) {
        const err = new Error('No modified user rows to save.');
        err.status = 400;
        return Promise.reject(err);
    }

    for (const item of updates) {
        if (item.username !== undefined && String(item.username).trim() === '') {
            const err = new Error('Username cannot be empty.');
            err.status = 400;
            return Promise.reject(err);
        }
        if (item.password !== undefined && String(item.password).trim().length < 4) {
            const err = new Error('Any entered password must be at least 4 characters long.');
            err.status = 400;
            return Promise.reject(err);
        }
    }

    return sendAdminJsonRequest('/api/users/bulk-update', {
        method: 'POST',
        body: { updates },
        token: explicitToken
    });
}

/**
 * Delete a user account via the admin API.
 */
export function deleteUserAccount(userId, explicitToken = '') {
    return sendAdminJsonRequest(`/api/users/${userId}`, {
        method: 'DELETE',
        token: explicitToken
    });
}

/**
 * Assign an admin-defined default password across all, role-filtered, or selected user logins.
 */
export function assignBulkDefaultPassword({ password, scope, role, userIds, excludeCurrentUser }, explicitToken = '') {
    const cleanPassword = String(password || '');
    if (cleanPassword.trim().length < 4) {
        const err = new Error('Default password must be at least 4 characters long.');
        err.status = 400;
        return Promise.reject(err);
    }

    return sendAdminJsonRequest('/api/users/bulk-password', {
        method: 'POST',
        body: {
            password: cleanPassword,
            scope,
            role,
            userIds,
            excludeCurrentUser: Boolean(excludeCurrentUser)
        },
        token: explicitToken
    });
}
