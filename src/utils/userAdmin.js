import API_BASE_URL from '../api';

export const USER_ROLE_OPTIONS = [
    { value: 'admin', label: 'Admin' },
    { value: 'superadmin', label: 'Super Admin' },
    { value: 'hod', label: 'HOD (Head of Department)' },
    { value: 'coe', label: 'COE (Controller of Examinations)' },
    { value: 'staff', label: 'Staff' },
    { value: 'student', label: 'Student' }
];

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
 * Filter users by free-text search query and role selection.
 */
export function filterUsersList(usersList = [], { search = '', roleFilter = 'all' } = {}) {
    const query = String(search || '').trim().toLowerCase();
    const normalizedRole = String(roleFilter || 'all').trim().toLowerCase();

    return (Array.isArray(usersList) ? usersList : []).filter((u) => {
        if (normalizedRole !== 'all' && String(u.role || '').toLowerCase() !== normalizedRole) {
            return false;
        }
        if (!query) return true;
        const haystack = [u.username, u.name, u.email, u.department, u.role]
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
