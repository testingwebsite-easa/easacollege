import React, { useEffect, useMemo, useState } from 'react';
import { departments as staticDepartments } from '../data/departmentsData';
import {
    USER_ROLE_OPTIONS,
    AVAILABLE_LOGIN_PORTALS,
    resolveUserPortalInfo,
    getCurrentAdminIdentity,
    filterUsersList,
    getBulkTargetUsers,
    buildUserDrafts,
    getSingleRowDiff,
    getModifiedUserUpdates,
    createUserAccount,
    updateUserAccount,
    saveBulkUserChanges,
    deleteUserAccount,
    assignBulkDefaultPassword
} from '../utils/userAdmin';

const DEFAULT_NEW_USER = {
    username: '',
    password: '',
    name: '',
    email: '',
    role: 'hod',
    department: '',
    isApproved: true
};

/**
 * Single-page Admin login & user manager displaying all available portals
 * alongside an inline editable table for usernames, roles, and passwords.
 */
const SinglePageUserManager = ({
    users = [],
    setUsers,
    onRefreshUsers,
    token = '',
    currentUser = null,
    themeMode = 'dark',
    onSessionExpired,
    onNotify
}) => {
    const isDark = themeMode !== 'light';

    const palette = useMemo(() => ({
        cardBg: isDark ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
        subCardBg: isDark ? 'rgba(15, 23, 42, 0.55)' : '#f8fafc',
        border: isDark ? 'var(--glass-border, rgba(255,255,255,0.12))' : '#e2e8f0',
        inputBg: isDark ? 'var(--bg-section, #0f172a)' : '#ffffff',
        inputBorder: isDark ? 'var(--glass-border, rgba(255,255,255,0.16))' : '#cbd5e1',
        textMain: isDark ? 'var(--text-main, #f8fafc)' : '#0f172a',
        textMuted: isDark ? 'var(--text-muted, #94a3b8)' : '#64748b',
        tableHeadBg: isDark ? 'rgba(0, 0, 0, 0.28)' : '#f1f5f9',
        primary: isDark ? '#3b82f6' : '#1d4ed8',
        primarySoft: isDark ? 'rgba(59, 130, 246, 0.16)' : '#dbeafe',
        primaryText: isDark ? '#93c5fd' : '#1d4ed8',
        successSoft: isDark ? 'rgba(16, 185, 129, 0.16)' : '#dcfce7',
        successText: isDark ? '#4ade80' : '#15803d',
        dirtyBg: isDark ? 'rgba(245, 158, 11, 0.08)' : '#fffbeb',
        dirtyBorder: isDark ? 'rgba(251, 191, 36, 0.35)' : '#fcd34d'
    }), [isDark]);

    const notify = (msg, type = 'success') => {
        if (onNotify) {
            onNotify(msg, type);
        } else {
            window.alert(msg);
        }
    };

    const handleApiError = (err, fallbackMsg) => {
        if (err?.status === 403 && onSessionExpired && onSessionExpired(403)) {
            return;
        }
        notify(err?.message || fallbackMsg, 'error');
    };

    // Inline row draft map keyed by user._id
    const [drafts, setDrafts] = useState(() => buildUserDrafts(users));
    const [showRowPasswords, setShowRowPasswords] = useState({});
    const [savingRowId, setSavingRowId] = useState(null);
    const [savingBatch, setSavingBatch] = useState(false);

    // Search, filters, and row checkboxes
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [portalFilter, setPortalFilter] = useState('all');
    const [selectedIds, setSelectedIds] = useState([]);

    // Inline Add New Login state
    const [showAddForm, setShowAddForm] = useState(false);
    const [newUserForm, setNewUserForm] = useState(DEFAULT_NEW_USER);
    const [showNewUserPassword, setShowNewUserPassword] = useState(false);
    const [creatingUser, setCreatingUser] = useState(false);

    // Bulk default password assignment state
    const [bulkForm, setBulkForm] = useState({
        password: '',
        scope: 'all',
        role: 'student',
        excludeCurrentUser: false
    });
    const [showBulkPassword, setShowBulkPassword] = useState(false);
    const [savingBulkPassword, setSavingBulkPassword] = useState(false);

    // Keep row drafts synchronized whenever fetched users list refreshes
    useEffect(() => {
        setDrafts(buildUserDrafts(users));
        setSelectedIds(prev => prev.filter(id => users.some(u => u._id === id)));
    }, [users]);

    const filteredUsers = useMemo(() => (
        filterUsersList(users, { search, roleFilter, portalFilter })
    ), [users, search, roleFilter, portalFilter]);

    const modifiedUpdates = useMemo(() => (
        getModifiedUserUpdates(users, drafts)
    ), [users, drafts]);

    const currentIdentity = useMemo(() => (
        getCurrentAdminIdentity(token, currentUser)
    ), [token, currentUser]);

    const bulkTargetCount = useMemo(() => (
        getBulkTargetUsers(users, {
            scope: bulkForm.scope,
            role: bulkForm.role,
            selectedIds,
            excludeCurrentUser: bulkForm.excludeCurrentUser,
            currentIdentity
        }).length
    ), [users, bulkForm.scope, bulkForm.role, selectedIds, bulkForm.excludeCurrentUser, currentIdentity]);

    const allFilteredSelected = filteredUsers.length > 0 && filteredUsers.every(u => selectedIds.includes(u._id));

    const updateDraftField = (userId, field, value) => {
        setDrafts(prev => ({
            ...prev,
            [userId]: {
                ...(prev[userId] || {}),
                [field]: value
            }
        }));
    };

    const handleCreateUser = async (e) => {
        e.preventDefault();
        if (!newUserForm.username.trim()) {
            notify('Username is required.', 'error');
            return;
        }
        if (String(newUserForm.password).trim().length < 4) {
            notify('Password must be at least 4 characters long.', 'error');
            return;
        }

        setCreatingUser(true);
        try {
            const res = await createUserAccount({
                username: newUserForm.username.trim(),
                password: newUserForm.password,
                name: newUserForm.name.trim(),
                email: newUserForm.email.trim(),
                role: newUserForm.role,
                department: newUserForm.department,
                isApproved: newUserForm.isApproved
            }, token);

            const created = res.data || res.user;
            if (onRefreshUsers) {
                await onRefreshUsers();
            } else if (created && setUsers) {
                setUsers(prev => [created, ...prev]);
            }
            setNewUserForm(DEFAULT_NEW_USER);
            setShowNewUserPassword(false);
            setShowAddForm(false);
            notify(`Added login "${created?.username || newUserForm.username.trim()}" successfully.`);
        } catch (err) {
            handleApiError(err, 'Failed to add login');
        } finally {
            setCreatingUser(false);
        }
    };

    const handleSaveSingleRow = async (userObj) => {
        const diff = getSingleRowDiff(userObj, drafts[userObj._id]);
        if (!diff) return;
        if (diff.username !== undefined && !diff.username.trim()) {
            notify('Username cannot be empty.', 'error');
            return;
        }
        if (diff.password !== undefined && diff.password.trim().length < 4) {
            notify('Password must be at least 4 characters long.', 'error');
            return;
        }

        setSavingRowId(userObj._id);
        try {
            const { _id: _omit, ...payload } = diff;
            const res = await updateUserAccount(userObj._id, payload, token);
            const updated = res.data || res;
            if (setUsers) {
                setUsers(prev => prev.map(u => (u._id === userObj._id ? updated : u)));
            }
            if (onRefreshUsers) {
                await onRefreshUsers();
            }
            notify(`Saved username & password settings for "${updated.username}".`);
        } catch (err) {
            handleApiError(err, 'Failed to save user changes');
        } finally {
            setSavingRowId(null);
        }
    };

    const handleSaveAllModified = async () => {
        if (modifiedUpdates.length === 0) return;
        setSavingBatch(true);
        try {
            const res = await saveBulkUserChanges(modifiedUpdates, token);
            if (onRefreshUsers) {
                await onRefreshUsers();
            } else if (Array.isArray(res.data) && setUsers) {
                const updatedMap = new Map(res.data.map(u => [u._id, u]));
                setUsers(prev => prev.map(u => updatedMap.get(u._id) || u));
            }
            notify(res.message || `Saved changes for ${modifiedUpdates.length} login(s).`);
        } catch (err) {
            handleApiError(err, 'Failed to save batch user changes');
        } finally {
            setSavingBatch(false);
        }
    };

    const handleDeleteRow = async (userObj) => {
        if (!window.confirm(`Are you sure you want to delete login "${userObj.username}"?`)) {
            return;
        }
        try {
            await deleteUserAccount(userObj._id, token);
            if (setUsers) {
                setUsers(prev => prev.filter(u => u._id !== userObj._id));
            }
            setSelectedIds(prev => prev.filter(id => id !== userObj._id));
            if (onRefreshUsers) {
                await onRefreshUsers();
            }
            notify(`Deleted login "${userObj.username}".`);
        } catch (err) {
            handleApiError(err, 'Failed to delete user');
        }
    };

    const handleAssignDefaultPassword = async (e) => {
        e.preventDefault();
        if (String(bulkForm.password).trim().length < 4) {
            notify('Default password must be at least 4 characters long.', 'error');
            return;
        }
        if (bulkTargetCount === 0) {
            notify('No matching logins selected.', 'error');
            return;
        }

        const scopeLabel = bulkForm.scope === 'all'
            ? 'ALL logins'
            : bulkForm.scope === 'role'
                ? `all "${bulkForm.role}" logins`
                : `${bulkTargetCount} selected login(s)`;

        if (!window.confirm(`Assign this default password to ${scopeLabel} (${bulkTargetCount} account(s))?`)) {
            return;
        }

        setSavingBulkPassword(true);
        try {
            const res = await assignBulkDefaultPassword({
                password: bulkForm.password,
                scope: bulkForm.scope,
                role: bulkForm.role,
                userIds: selectedIds,
                excludeCurrentUser: bulkForm.excludeCurrentUser
            }, token);

            setBulkForm(prev => ({ ...prev, password: '' }));
            setShowBulkPassword(false);
            if (bulkForm.scope === 'selected') {
                setSelectedIds([]);
            }
            if (onRefreshUsers) {
                await onRefreshUsers();
            }
            notify(res.message || `Default password assigned to ${bulkTargetCount} login(s).`);
        } catch (err) {
            handleApiError(err, 'Failed to assign default password');
        } finally {
            setSavingBulkPassword(false);
        }
    };

    const inputStyle = {
        width: '100%',
        padding: '0.5rem 0.65rem',
        borderRadius: '7px',
        border: `1px solid ${palette.inputBorder}`,
        background: palette.inputBg,
        color: palette.textMain,
        fontSize: '0.84rem',
        outline: 'none'
    };

    return (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
            {/* HEADER */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.9rem' }}>
                <div>
                    <h2 style={{ margin: 0, color: palette.textMain }}>
                        Available Logins &amp; Single-Page User Management
                    </h2>
                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.86rem', color: palette.textMuted }}>
                        View every available login portal, edit usernames and passwords for all accounts directly on this page, or add new logins.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    {modifiedUpdates.length > 0 && (
                        <>
                            <button
                                type="button"
                                onClick={() => setDrafts(buildUserDrafts(users))}
                                style={{
                                    padding: '0.55rem 0.9rem',
                                    borderRadius: '8px',
                                    border: `1px solid ${palette.border}`,
                                    background: 'transparent',
                                    color: palette.textMuted,
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                }}
                            >
                                Discard Edits
                            </button>
                            <button
                                type="button"
                                disabled={savingBatch}
                                onClick={handleSaveAllModified}
                                style={{
                                    padding: '0.6rem 1.1rem',
                                    borderRadius: '8px',
                                    border: 'none',
                                    background: '#10b981',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                }}
                            >
                                {savingBatch ? 'Saving All...' : `Save All Changes (${modifiedUpdates.length})`}
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => setShowAddForm(prev => !prev)}
                        className="btn btn-primary"
                        style={{
                            padding: '0.6rem 1.05rem',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontWeight: 700
                        }}
                    >
                        {showAddForm ? 'Close Add Form' : '+ Add New Login'}
                    </button>
                </div>
            </div>

            {/* AVAILABLE PORTALS DIRECTORY */}
            <div style={{
                padding: '1rem 1.15rem',
                borderRadius: '12px',
                border: `1px solid ${palette.border}`,
                background: palette.subCardBg
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <div>
                        <strong style={{ fontSize: '0.94rem', color: palette.textMain }}>
                            Available Portals on This Website ({AVAILABLE_LOGIN_PORTALS.length})
                        </strong>
                        <span style={{ marginLeft: '0.6rem', fontSize: '0.8rem', color: palette.textMuted }}>
                            Click any portal card to filter logins that access it
                        </span>
                    </div>
                    {portalFilter !== 'all' && (
                        <button
                            type="button"
                            onClick={() => setPortalFilter('all')}
                            style={{
                                padding: '0.25rem 0.65rem',
                                borderRadius: '999px',
                                border: `1px solid ${palette.border}`,
                                background: palette.cardBg,
                                color: palette.primaryText,
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            Show All Portals
                        </button>
                    )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.65rem' }}>
                    {AVAILABLE_LOGIN_PORTALS.map(portal => {
                        const accountCount = users.filter(u => portal.allowedRoles.includes(String(u.role || '').toLowerCase())).length;
                        const active = portalFilter === portal.id;
                        return (
                            <button
                                key={portal.id}
                                type="button"
                                onClick={() => setPortalFilter(prev => (prev === portal.id ? 'all' : portal.id))}
                                style={{
                                    textAlign: 'left',
                                    padding: '0.75rem 0.85rem',
                                    borderRadius: '10px',
                                    border: `1px solid ${active ? palette.primary : palette.border}`,
                                    background: active ? palette.primarySoft : palette.cardBg,
                                    color: palette.textMain,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.25rem'
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                                    <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>{portal.name}</span>
                                    <span style={{
                                        padding: '2px 7px',
                                        borderRadius: '999px',
                                        fontSize: '0.72rem',
                                        fontWeight: 700,
                                        background: palette.primarySoft,
                                        color: palette.primaryText
                                    }}>
                                        {accountCount} login{accountCount === 1 ? '' : 's'}
                                    </span>
                                </div>
                                <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: palette.primaryText }}>
                                    {portal.routes}
                                </div>
                                <div style={{ fontSize: '0.74rem', color: palette.textMuted }}>
                                    Roles: {portal.allowedRoles.map(r => r.toUpperCase()).join(', ')}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* INLINE ADD NEW LOGIN FORM */}
            {showAddForm && (
                <form
                    onSubmit={handleCreateUser}
                    style={{
                        padding: '1.15rem',
                        borderRadius: '12px',
                        border: `1px solid ${palette.primary}`,
                        background: palette.subCardBg,
                        display: 'grid',
                        gap: '0.85rem'
                    }}
                >
                    <strong style={{ fontSize: '0.96rem', color: palette.textMain }}>
                        Add New User / Login Account (Single-Page Create)
                    </strong>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Username *
                            </label>
                            <input
                                type="text"
                                required
                                value={newUserForm.username}
                                onChange={e => setNewUserForm({ ...newUserForm, username: e.target.value })}
                                placeholder="e.g. hodcse"
                                style={inputStyle}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Password * (Min 4 chars)
                            </label>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                                <input
                                    type={showNewUserPassword ? 'text' : 'password'}
                                    required
                                    minLength={4}
                                    value={newUserForm.password}
                                    onChange={e => setNewUserForm({ ...newUserForm, password: e.target.value })}
                                    placeholder="Assign password"
                                    style={{ ...inputStyle, flex: 1 }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowNewUserPassword(prev => !prev)}
                                    style={{
                                        padding: '0 0.65rem',
                                        borderRadius: '7px',
                                        border: `1px solid ${palette.inputBorder}`,
                                        background: palette.cardBg,
                                        color: palette.textMain,
                                        fontSize: '0.78rem',
                                        cursor: 'pointer'
                                    }}
                                >
                                    {showNewUserPassword ? 'Hide' : 'Show'}
                                </button>
                            </div>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Full Name
                            </label>
                            <input
                                type="text"
                                value={newUserForm.name}
                                onChange={e => setNewUserForm({ ...newUserForm, name: e.target.value })}
                                placeholder="Display name"
                                style={inputStyle}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Email (optional)
                            </label>
                            <input
                                type="email"
                                value={newUserForm.email}
                                onChange={e => setNewUserForm({ ...newUserForm, email: e.target.value })}
                                placeholder="Auto-generated if empty"
                                style={inputStyle}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Role
                            </label>
                            <select
                                value={newUserForm.role}
                                onChange={e => setNewUserForm({ ...newUserForm, role: e.target.value })}
                                style={inputStyle}
                            >
                                {USER_ROLE_OPTIONS.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Department
                            </label>
                            <select
                                value={newUserForm.department}
                                onChange={e => setNewUserForm({ ...newUserForm, department: e.target.value })}
                                style={inputStyle}
                            >
                                <option value="">None / General Administration</option>
                                {staticDepartments.map(d => (
                                    <option key={d.id} value={d.name}>{d.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem', color: palette.textMain, cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={newUserForm.isApproved}
                                onChange={e => setNewUserForm({ ...newUserForm, isApproved: e.target.checked })}
                            />
                            Approved Immediately (Active Login)
                        </label>
                        <button type="submit" disabled={creatingUser} className="btn btn-primary" style={{ padding: '0.55rem 1.15rem', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
                            {creatingUser ? 'Creating...' : 'Create Login'}
                        </button>
                    </div>
                </form>
            )}

            {/* ASSIGN DEFAULT PASSWORD ACROSS LOGINS (ADMIN ONLY) */}
            <form
                onSubmit={handleAssignDefaultPassword}
                style={{
                    padding: '1rem 1.15rem',
                    borderRadius: '12px',
                    border: `1px solid ${palette.border}`,
                    background: palette.subCardBg,
                    display: 'grid',
                    gap: '0.75rem'
                }}
            >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                        <strong style={{ fontSize: '0.94rem', color: palette.textMain }}>
                            Assign Common Default Password (Admin Only)
                        </strong>
                        <div style={{ fontSize: '0.8rem', color: palette.textMuted }}>
                            Assign one default password set by you across all logins, a role, or checked rows below.
                        </div>
                    </div>
                    <span style={{ padding: '3px 10px', borderRadius: '999px', fontSize: '0.78rem', fontWeight: 700, background: palette.primarySoft, color: palette.primaryText }}>
                        Target: {bulkTargetCount} of {users.length} account(s)
                    </span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem', alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>Apply To</label>
                        <select
                            value={bulkForm.scope}
                            onChange={e => setBulkForm({ ...bulkForm, scope: e.target.value })}
                            style={inputStyle}
                        >
                            <option value="all">All Logins (Every User)</option>
                            <option value="role">Specific Role</option>
                            <option value="selected">Selected Users ({selectedIds.length} checked)</option>
                        </select>
                    </div>

                    {bulkForm.scope === 'role' && (
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>Target Role</label>
                            <select
                                value={bulkForm.role}
                                onChange={e => setBulkForm({ ...bulkForm, role: e.target.value })}
                                style={inputStyle}
                            >
                                {USER_ROLE_OPTIONS.map(opt => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                            Default Password (Min 4 Chars)
                        </label>
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <input
                                type={showBulkPassword ? 'text' : 'password'}
                                value={bulkForm.password}
                                onChange={e => setBulkForm({ ...bulkForm, password: e.target.value })}
                                placeholder="Enter password to assign"
                                minLength={4}
                                required
                                style={{ ...inputStyle, flex: 1 }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowBulkPassword(prev => !prev)}
                                style={{
                                    padding: '0 0.7rem',
                                    borderRadius: '7px',
                                    border: `1px solid ${palette.inputBorder}`,
                                    background: palette.cardBg,
                                    color: palette.textMain,
                                    fontSize: '0.78rem',
                                    cursor: 'pointer'
                                }}
                            >
                                {showBulkPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>
                    </div>

                    <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={savingBulkPassword || bulkTargetCount === 0}
                        style={{ padding: '0.55rem 0.95rem', borderRadius: '8px', fontWeight: 700, opacity: (savingBulkPassword || bulkTargetCount === 0) ? 0.6 : 1 }}
                    >
                        {savingBulkPassword ? 'Assigning...' : `Assign Default Password (${bulkTargetCount})`}
                    </button>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: palette.textMuted, cursor: 'pointer' }}>
                    <input
                        type="checkbox"
                        checked={bulkForm.excludeCurrentUser}
                        onChange={e => setBulkForm({ ...bulkForm, excludeCurrentUser: e.target.checked })}
                    />
                    Keep my currently logged-in account password unchanged
                </label>
            </form>

            {/* SEARCH & FILTER BAR */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
                <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search username, name, email, department, or portal..."
                    style={{ ...inputStyle, flex: '1 1 250px', padding: '0.6rem 0.85rem' }}
                />
                <select
                    value={roleFilter}
                    onChange={e => setRoleFilter(e.target.value)}
                    style={{ ...inputStyle, width: 'auto', minWidth: '175px', padding: '0.6rem 0.85rem' }}
                >
                    <option value="all">All Roles ({users.length})</option>
                    {USER_ROLE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label} ({users.filter(u => u.role === opt.value).length})
                        </option>
                    ))}
                </select>
                {selectedIds.length > 0 && (
                    <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        style={{
                            padding: '0.55rem 0.85rem',
                            borderRadius: '8px',
                            border: `1px solid ${palette.border}`,
                            background: 'transparent',
                            color: palette.textMuted,
                            fontSize: '0.82rem',
                            cursor: 'pointer'
                        }}
                    >
                        Clear Checked ({selectedIds.length})
                    </button>
                )}
            </div>

            {/* SINGLE-PAGE INLINE EDITABLE TABLE */}
            <div style={{ overflowX: 'auto', borderRadius: '12px', border: `1px solid ${palette.border}`, background: palette.cardBg }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1060px' }}>
                    <thead>
                        <tr style={{ textAlign: 'left', background: palette.tableHeadBg }}>
                            <th style={{ padding: '0.75rem', width: '38px' }}>
                                <input
                                    type="checkbox"
                                    aria-label="Select all filtered users"
                                    checked={allFilteredSelected}
                                    onChange={(e) => {
                                        if (e.target.checked) {
                                            const merged = new Set([...selectedIds, ...filteredUsers.map(u => u._id)]);
                                            setSelectedIds(Array.from(merged));
                                        } else {
                                            const visibleSet = new Set(filteredUsers.map(u => u._id));
                                            setSelectedIds(prev => prev.filter(id => !visibleSet.has(id)));
                                        }
                                    }}
                                />
                            </th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem' }}>Available Login / Portal &amp; Contact</th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem', width: '175px' }}>Username (Editable)</th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem', width: '165px' }}>Role &amp; Department</th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem', width: '220px' }}>Set New Password</th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem', width: '95px' }}>Approved</th>
                            <th style={{ padding: '0.75rem', fontSize: '0.82rem', width: '145px' }}>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredUsers.length === 0 ? (
                            <tr>
                                <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: palette.textMuted }}>
                                    No logins match the active filter.
                                </td>
                            </tr>
                        ) : (
                            filteredUsers.map(userObj => {
                                const draft = drafts[userObj._id] || {
                                    username: userObj.username || '',
                                    email: userObj.email || '',
                                    name: userObj.name || '',
                                    role: userObj.role || 'student',
                                    department: userObj.department || '',
                                    isApproved: userObj.isApproved !== false,
                                    password: ''
                                };
                                const isDirty = Boolean(getSingleRowDiff(userObj, draft));
                                const portalMeta = resolveUserPortalInfo({ ...userObj, role: draft.role });
                                const isPwdVisible = Boolean(showRowPasswords[userObj._id]);

                                return (
                                    <tr
                                        key={userObj._id}
                                        style={{
                                            borderBottom: `1px solid ${palette.border}`,
                                            background: isDirty ? palette.dirtyBg : 'transparent'
                                        }}
                                    >
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <input
                                                type="checkbox"
                                                aria-label={`Select login ${userObj.username}`}
                                                checked={selectedIds.includes(userObj._id)}
                                                onChange={(e) => {
                                                    setSelectedIds(prev => e.target.checked
                                                        ? [...prev, userObj._id]
                                                        : prev.filter(id => id !== userObj._id)
                                                    );
                                                }}
                                            />
                                        </td>

                                        {/* Portal + Inline Name & Email */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: '6px',
                                                    fontSize: '0.74rem',
                                                    fontWeight: 700,
                                                    background: palette.primarySoft,
                                                    color: palette.primaryText
                                                }}>
                                                    {portalMeta.label}
                                                </span>
                                                {userObj.passwordUpdatedByAdmin && (
                                                    <span style={{
                                                        padding: '2px 7px',
                                                        borderRadius: '6px',
                                                        fontSize: '0.7rem',
                                                        fontWeight: 600,
                                                        background: palette.successSoft,
                                                        color: palette.successText
                                                    }}>
                                                        Admin Password Set
                                                    </span>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: palette.textMuted, marginBottom: '0.45rem' }}>
                                                {portalMeta.routes}
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                                                <input
                                                    type="text"
                                                    value={draft.name}
                                                    onChange={e => updateDraftField(userObj._id, 'name', e.target.value)}
                                                    placeholder="Display name"
                                                    aria-label={`Full name for ${userObj.username}`}
                                                    style={{ ...inputStyle, padding: '0.35rem 0.5rem', fontSize: '0.78rem' }}
                                                />
                                                <input
                                                    type="email"
                                                    value={draft.email}
                                                    onChange={e => updateDraftField(userObj._id, 'email', e.target.value)}
                                                    placeholder="Email address"
                                                    aria-label={`Email for ${userObj.username}`}
                                                    style={{ ...inputStyle, padding: '0.35rem 0.5rem', fontSize: '0.78rem' }}
                                                />
                                            </div>
                                        </td>

                                        {/* Inline Username Editor */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <input
                                                type="text"
                                                value={draft.username}
                                                onChange={e => updateDraftField(userObj._id, 'username', e.target.value)}
                                                aria-label={`Username for ${userObj.username}`}
                                                style={{
                                                    ...inputStyle,
                                                    fontWeight: 700,
                                                    borderColor: draft.username !== (userObj.username || '') ? palette.dirtyBorder : palette.inputBorder
                                                }}
                                            />
                                        </td>

                                        {/* Inline Role + Department Editor */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <div style={{ display: 'grid', gap: '0.4rem' }}>
                                                <select
                                                    value={draft.role}
                                                    onChange={e => updateDraftField(userObj._id, 'role', e.target.value)}
                                                    aria-label={`Role for ${userObj.username}`}
                                                    style={{ ...inputStyle, padding: '0.42rem 0.5rem', fontSize: '0.8rem' }}
                                                >
                                                    {USER_ROLE_OPTIONS.map(opt => (
                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                    ))}
                                                </select>
                                                <select
                                                    value={draft.department}
                                                    onChange={e => updateDraftField(userObj._id, 'department', e.target.value)}
                                                    aria-label={`Department for ${userObj.username}`}
                                                    style={{ ...inputStyle, padding: '0.38rem 0.5rem', fontSize: '0.77rem' }}
                                                >
                                                    <option value="">None / General</option>
                                                    {staticDepartments.map(d => (
                                                        <option key={d.id} value={d.name}>{d.name}</option>
                                                    ))}
                                                    {draft.department && !staticDepartments.some(d => d.name === draft.department) && (
                                                        <option value={draft.department}>{draft.department}</option>
                                                    )}
                                                </select>
                                            </div>
                                        </td>

                                        {/* Inline Password Input */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <div style={{ display: 'flex', gap: '0.3rem' }}>
                                                <input
                                                    type={isPwdVisible ? 'text' : 'password'}
                                                    value={draft.password}
                                                    onChange={e => updateDraftField(userObj._id, 'password', e.target.value)}
                                                    placeholder="New password (min 4)"
                                                    aria-label={`New password for ${userObj.username}`}
                                                    style={{
                                                        ...inputStyle,
                                                        flex: 1,
                                                        borderColor: draft.password ? palette.dirtyBorder : palette.inputBorder
                                                    }}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowRowPasswords(prev => ({ ...prev, [userObj._id]: !prev[userObj._id] }))}
                                                    style={{
                                                        padding: '0 0.55rem',
                                                        borderRadius: '7px',
                                                        border: `1px solid ${palette.inputBorder}`,
                                                        background: palette.subCardBg,
                                                        color: palette.textMain,
                                                        fontSize: '0.75rem',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    {isPwdVisible ? 'Hide' : 'Show'}
                                                </button>
                                            </div>
                                        </td>

                                        {/* Approved Toggle */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: palette.textMain, cursor: 'pointer', marginTop: '0.4rem' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={draft.isApproved}
                                                    onChange={e => updateDraftField(userObj._id, 'isApproved', e.target.checked)}
                                                />
                                                {draft.isApproved ? 'Active' : 'Pending'}
                                            </label>
                                        </td>

                                        {/* Row Actions */}
                                        <td style={{ padding: '0.75rem', verticalAlign: 'top' }}>
                                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                                <button
                                                    type="button"
                                                    disabled={!isDirty || savingRowId === userObj._id}
                                                    onClick={() => handleSaveSingleRow(userObj)}
                                                    style={{
                                                        padding: '0.42rem 0.7rem',
                                                        borderRadius: '6px',
                                                        border: 'none',
                                                        background: isDirty ? '#10b981' : (isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0'),
                                                        color: isDirty ? '#ffffff' : palette.textMuted,
                                                        fontWeight: 700,
                                                        fontSize: '0.78rem',
                                                        cursor: isDirty ? 'pointer' : 'default'
                                                    }}
                                                >
                                                    {savingRowId === userObj._id ? 'Saving...' : 'Save'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteRow(userObj)}
                                                    style={{
                                                        padding: '0.42rem 0.65rem',
                                                        borderRadius: '6px',
                                                        border: 'none',
                                                        background: '#ef4444',
                                                        color: '#ffffff',
                                                        fontWeight: 600,
                                                        fontSize: '0.78rem',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default SinglePageUserManager;
