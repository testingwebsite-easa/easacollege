import API_BASE_URL from '../api';

export const USER_ROLE_OPTIONS = [
    { value: 'admin', label: 'Admin' },
    { value: 'superadmin', label: 'Super Admin' },
    { value: 'hod', label: 'HOD (Head of Department)' },
    { value: 'coe', label: 'COE (Controller of Examinations)' },
    { value: 'staff', label: 'Staff' },
    { value: 'student', label: 'Student' }
];

export const PORTAL_PAGE_SECTIONS = [
    {
        portalKey: 'coe_marksheet',
        title: 'Certificate',
        subtitle: 'COE Marksheet & Certificate Collection Portal',
        routes: '/admin/certificates, /coe/certificate-report',
        defaultRole: 'coe',
        defaultDepartment: 'Controller of Examinations',
        allowedRoles: ['coe', 'admin', 'superadmin']
    },
    {
        portalKey: 'careers_admin',
        title: 'Career Application',
        subtitle: 'Careers & Job Applications Admin Portal',
        routes: '/admin/applications',
        defaultRole: 'admin',
        defaultDepartment: 'Human Resources',
        allowedRoles: ['admin', 'superadmin']
    },
    {
        portalKey: 'admissions_admin',
        title: 'Admission & Enquiries',
        subtitle: 'Student Admissions & Enquiries Portal',
        routes: '/admin/admissions, /admin/enquiries',
        defaultRole: 'admin',
        defaultDepartment: 'Admissions Cell',
        allowedRoles: ['admin', 'superadmin']
    },
    {
        portalKey: 'master_admin',
        title: 'Master Admin Dashboard',
        subtitle: 'Full Campus CMS & User Management Portal',
        routes: '/admin, /admin/login',
        defaultRole: 'admin',
        defaultDepartment: 'Administration',
        allowedRoles: ['admin', 'superadmin']
    },
    {
        portalKey: 'ug_admin',
        title: 'UG Syllabus Admin',
        subtitle: 'UG Autonomous Syllabus & Curriculum Portal',
        routes: '/admin/syllabus, /syllabus-login',
        defaultRole: 'admin',
        defaultDepartment: 'All UG Departments',
        allowedRoles: ['admin', 'superadmin']
    },
    {
        portalKey: 'pg_admin',
        title: 'PG Syllabus Admin',
        subtitle: 'PG Programmes Syllabus Coordinator Portal',
        routes: '/pg-login, /admin/syllabus/pg',
        defaultRole: 'admin',
        defaultDepartment: 'Master of Business Administration',
        allowedRoles: ['admin', 'superadmin']
    },
    {
        portalKey: 'dept_portal',
        title: 'Department HOD / Staff / Student',
        subtitle: 'Department Syllabus & Faculty / Student Dashboard',
        routes: '/login, /dashboard, /syllabus-dashboard',
        defaultRole: 'hod',
        defaultDepartment: '',
        allowedRoles: ['hod', 'staff', 'student']
    }
];

export const AVAILABLE_LOGIN_PORTALS = PORTAL_PAGE_SECTIONS.map(sec => ({
    id: sec.portalKey,
    name: sec.title,
    routes: sec.routes,
    allowedRoles: sec.allowedRoles,
    description: sec.subtitle
}));

const SCOPED_ADMIN_PORTALS = new Set([
    'coe_marksheet',
    'careers_admin',
    'admissions_admin',
    'ug_admin',
    'pg_admin'
]);

/**
 * Decode payload claims from a JWT token safely.
 */
export function decodeJwtClaims(token = '') {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
        return null;
    }
    try {
        const base64Payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(base64Payload));
    } catch {
        return null;
    }
}

/**
 * Verify whether an authenticated user/token is authorized for a specific login portal page.
 */
export function canUserAccessPortal(userOrClaims, targetPortalKey) {
    if (!userOrClaims) return false;
    const role = String(userOrClaims.role || '').toLowerCase().trim();
    const portalKey = String(userOrClaims.portalKey || '').toLowerCase().trim();
    const target = String(targetPortalKey || '').toLowerCase().trim();

    if (role === 'superadmin' || portalKey === 'master_admin') {
        return true;
    }
    if (portalKey && portalKey === target) {
        return true;
    }
    if (target === 'coe_marksheet') {
        return role === 'coe' || (role === 'admin' && !portalKey);
    }
    if (role === 'admin' && !SCOPED_ADMIN_PORTALS.has(portalKey)) {
        return true;
    }
    if (target === 'dept_portal') {
        return ['hod', 'staff', 'student', 'admin', 'superadmin'].includes(role);
    }
    return false;
}

/**
 * Determine which portal page section a user belongs to in the Admin table view.
 */
export function resolveUserSectionKey(user = {}) {
    const portalKey = String(user.portalKey || '').toLowerCase().trim();
    if (PORTAL_PAGE_SECTIONS.some(s => s.portalKey === portalKey)) {
        return portalKey;
    }

    const role = String(user.role || '').toLowerCase().trim();
    const uname = String(user.username || '').toLowerCase().trim();

    if (role === 'coe' || uname === 'marksheet') return 'coe_marksheet';
    if (uname === 'careeradmin') return 'careers_admin';
    if (uname === 'admissionadmin') return 'admissions_admin';
    if (uname === 'ugadmin') return 'ug_admin';
    if (uname === 'pgadmin') return 'pg_admin';
    if (role === 'admin' || role === 'superadmin') return 'master_admin';
    return 'dept_portal';
}

/**
 * Resolve which login portal(s) a given user account accesses.
 */
export function resolveUserPortalInfo(user = {}) {
    const sectionKey = resolveUserSectionKey(user);
    const sec = PORTAL_PAGE_SECTIONS.find(s => s.portalKey === sectionKey);
    if (!sec) {
        return { label: 'Portal Login', routes: '/login' };
    }
    return {
        label: sec.title,
        routes: sec.routes
    };
}

/**
 * Group users into ordered page-wise portal sections.
 */
export function groupUsersByPortalPage(usersList = [], { search = '', roleFilter = 'all', portalFilter = 'all' } = {}) {
    const filtered = filterUsersList(usersList, { search, roleFilter, portalFilter });
    const sections = PORTAL_PAGE_SECTIONS.filter(sec => portalFilter === 'all' || sec.portalKey === portalFilter);

    return sections.map(sec => ({
        ...sec,
        users: filtered.filter(u => resolveUserSectionKey(u) === sec.portalKey)
    }));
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
 * Resolve a valid token for a scoped sub-portal page without accepting tokens from unrelated pages.
 */
export function getScopedPortalToken(targetPortalKey, dedicatedStorageKey) {
    if (typeof window === 'undefined') return '';
    const dedicated = localStorage.getItem(dedicatedStorageKey) || '';
    if (dedicated) {
        const claims = decodeJwtClaims(dedicated);
        if (claims && canUserAccessPortal(claims, targetPortalKey)) {
            return dedicated;
        }
        localStorage.removeItem(dedicatedStorageKey);
    }

    const masterToken = localStorage.getItem('admin_token') || '';
    if (masterToken) {
        const claims = decodeJwtClaims(masterToken);
        if (claims && canUserAccessPortal(claims, targetPortalKey)) {
            return masterToken;
        }
    }
    return '';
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

    const payload = decodeJwtClaims(getStoredAdminToken(explicitToken));
    if (!payload) return { id: '', username: '' };

    return {
        id: String(payload.userId || payload.id || ''),
        username: String(payload.username || '')
    };
}

/**
 * Filter users by free-text search query, role selection, and optional portal ID.
 */
export function filterUsersList(usersList = [], { search = '', roleFilter = 'all', portalFilter = 'all' } = {}) {
    const query = String(search || '').trim().toLowerCase();
    const normalizedRole = String(roleFilter || 'all').trim().toLowerCase();

    return (Array.isArray(usersList) ? usersList : []).filter((u) => {
        const userRole = String(u.role || '').toLowerCase();
        if (normalizedRole !== 'all' && userRole !== normalizedRole) {
            return false;
        }
        if (portalFilter !== 'all' && resolveUserSectionKey(u) !== portalFilter) {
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
            portalKey: resolveUserSectionKey(u),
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
    const currentPortal = resolveUserSectionKey(user);
    if (draft.portalKey && String(draft.portalKey) !== currentPortal) {
        changes.portalKey = draft.portalKey;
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
