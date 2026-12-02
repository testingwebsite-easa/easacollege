import React, { useEffect, useMemo, useState } from 'react';
import { departments as staticDepartments } from '../data/departmentsData';
import {
    USER_ROLE_OPTIONS,
    PORTAL_PAGE_SECTIONS,
    groupUsersByPortalPage,
    getCurrentAdminIdentity,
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

const PORTAL_DEFAULT_DEPTS = [
    'Administration',
    'Admissions Cell',
    'Human Resources',
    'Controller of Examinations',
    'All UG Departments'
];

const buildInitialNewUserForm = (portalKey = 'master_admin') => {
    const sec = PORTAL_PAGE_SECTIONS.find(s => s.portalKey === portalKey) || PORTAL_PAGE_SECTIONS[0];
    return {
        portalKey: sec.portalKey,
        username: '',
        password: '',
        name: '',
        email: '',
        role: sec.defaultRole || 'admin',
        department: sec.defaultDepartment || '',
        isApproved: true
    };
};

/**
 * Page-wise Admin user manager grouping all available logins by portal page
 * with inline Username, Password, Role, Department, Reset, and Delete controls.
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

    const [drafts, setDrafts] = useState(() => buildUserDrafts(users));
    const [showRowPasswords, setShowRowPasswords] = useState({});
    const [savingRowId, setSavingRowId] = useState(null);
    const [savingBatch, setSavingBatch] = useState(false);

    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [portalFilter, setPortalFilter] = useState('all');
    const [selectedIds, setSelectedIds] = useState([]);

    const [showAddForm, setShowAddForm] = useState(false);
    const [newUserForm, setNewUserForm] = useState(() => buildInitialNewUserForm('careers_admin'));
    const [showNewUserPassword, setShowNewUserPassword] = useState(false);
    const [creatingUser, setCreatingUser] = useState(false);

    const [bulkForm, setBulkForm] = useState({
        password: '',
        scope: 'all',
        role: 'student',
        excludeCurrentUser: false
    });
    const [showBulkPassword, setShowBulkPassword] = useState(false);
    const [savingBulkPassword, setSavingBulkPassword] = useState(false);

    useEffect(() => {
        setDrafts(buildUserDrafts(users));
        setSelectedIds(prev => prev.filter(id => users.some(u => u._id === id)));
    }, [users]);

    const groupedSections = useMemo(() => (
        groupUsersByPortalPage(users, { search, roleFilter, portalFilter })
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

    const departmentOptions = useMemo(() => {
        const names = new Set([...PORTAL_DEFAULT_DEPTS, ...staticDepartments.map(d => d.name)]);
        for (const u of users) {
            if (u.department) names.add(u.department);
        }
        return Array.from(names);
    }, [users]);

    const updateDraftField = (userId, field, value) => {
        setDrafts(prev => ({
            ...prev,
            [userId]: {
                ...(prev[userId] || {}),
                [field]: value
            }
        }));
    };

    const openAddForPortal = (portalKey) => {
        setNewUserForm(buildInitialNewUserForm(portalKey));
        setShowNewUserPassword(false);
        setShowAddForm(true);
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
                portalKey: newUserForm.portalKey,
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
            setNewUserForm(buildInitialNewUserForm(newUserForm.portalKey));
            setShowNewUserPassword(false);
            setShowAddForm(false);
            notify(`Added login "${created?.username || newUserForm.username.trim()}" successfully.`);
        } catch (err) {
            handleApiError(err, 'Failed to add login');
        } finally {
            setCreatingUser(false);
        }
    };

    const handleResetOrSaveRow = async (userObj) => {
        const draft = drafts[userObj._id] || {};
        const diff = getSingleRowDiff(userObj, draft);

        // If user edited fields or entered a new password in the row, save them directly;
        // otherwise prompt directly for the new password to reset this login cleanly.
        let payload = null;
        if (diff) {
            const { _id: _omit, ...rest } = diff;
            if (rest.username !== undefined && !String(rest.username).trim()) {
                notify('Username cannot be empty.', 'error');
                return;
            }
            if (rest.password !== undefined && String(rest.password).trim().length < 4) {
                notify('Password must be at least 4 characters long.', 'error');
                return;
            }
            payload = rest;
        } else {
            const entered = window.prompt(
                `Enter new password for "${userObj.username}" (min 4 characters):`
            );
            if (entered === null) return;
            if (entered.trim().length < 4) {
                notify('Password must be at least 4 characters long.', 'error');
                return;
            }
            payload = { password: entered };
        }

        setSavingRowId(userObj._id);
        try {
            const res = await updateUserAccount(userObj._id, payload, token);
            const updated = res.data || res;
            if (setUsers) {
                setUsers(prev => prev.map(u => (u._id === userObj._id ? updated : u)));
            }
            if (onRefreshUsers) {
                await onRefreshUsers();
            }
            notify(`Login credentials updated for "${updated.username}".`);
        } catch (err) {
            handleApiError(err, 'Failed to reset user credentials');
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
        padding: '0.48rem 0.65rem',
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
                        Page-Wise Login &amp; Password Management
                    </h2>
                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.86rem', color: palette.textMuted }}>
                        Set a different username and password for each login page (Certificate, Career Application, Admission, Syllabus, Master Admin, and Departments).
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
                        onClick={() => {
                            if (showAddForm) {
                                setShowAddForm(false);
                            } else {
                                openAddForPortal(portalFilter !== 'all' ? portalFilter : 'careers_admin');
                            }
                        }}
                        className="btn btn-primary"
                        style={{ padding: '0.6rem 1.05rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                    >
                        {showAddForm ? 'Close Add Form' : '+ Add New Login'}
                    </button>
                </div>
            </div>

            {/* PAGE FILTER CHIPS */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <button
                    type="button"
                    onClick={() => setPortalFilter('all')}
                    style={{
                        padding: '0.45rem 0.85rem',
                        borderRadius: '999px',
                        border: `1px solid ${portalFilter === 'all' ? palette.primary : palette.border}`,
                        background: portalFilter === 'all' ? palette.primarySoft : palette.cardBg,
                        color: portalFilter === 'all' ? palette.primaryText : palette.textMain,
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer'
                    }}
                >
                    All Login Pages ({users.length})
                </button>
                {PORTAL_PAGE_SECTIONS.map(sec => {
                    const count = users.filter(u => {
                        const secMatches = groupUsersByPortalPage([u]).find(g => g.portalKey === sec.portalKey)?.users.length;
                        return secMatches > 0;
                    }).length;
                    const active = portalFilter === sec.portalKey;
                    return (
                        <button
                            key={sec.portalKey}
                            type="button"
                            onClick={() => setPortalFilter(prev => (prev === sec.portalKey ? 'all' : sec.portalKey))}
                            style={{
                                padding: '0.45rem 0.85rem',
                                borderRadius: '999px',
                                border: `1px solid ${active ? palette.primary : palette.border}`,
                                background: active ? palette.primarySoft : palette.cardBg,
                                color: active ? palette.primaryText : palette.textMain,
                                fontWeight: 600,
                                fontSize: '0.8rem',
                                cursor: 'pointer'
                            }}
                        >
                            {sec.title} ({count})
                        </button>
                    );
                })}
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
                        Add New Login for a Specific Page
                    </strong>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Login Page Section *
                            </label>
                            <select
                                value={newUserForm.portalKey}
                                onChange={e => {
                                    const nextKey = e.target.value;
                                    const sec = PORTAL_PAGE_SECTIONS.find(s => s.portalKey === nextKey);
                                    setNewUserForm(prev => ({
                                        ...prev,
                                        portalKey: nextKey,
                                        role: sec ? sec.defaultRole : prev.role,
                                        department: sec && sec.defaultDepartment ? sec.defaultDepartment : prev.department
                                    }));
                                }}
                                style={inputStyle}
                            >
                                {PORTAL_PAGE_SECTIONS.map(sec => (
                                    <option key={sec.portalKey} value={sec.portalKey}>{sec.title}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Username *
                            </label>
                            <input
                                type="text"
                                required
                                value={newUserForm.username}
                                onChange={e => setNewUserForm({ ...newUserForm, username: e.target.value })}
                                placeholder="e.g. admission_user"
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
                                <option value="">None / General</option>
                                {departmentOptions.map(deptName => (
                                    <option key={deptName} value={deptName}>{deptName}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', color: palette.textMuted, marginBottom: '0.25rem' }}>
                                Full Name (optional)
                            </label>
                            <input
                                type="text"
                                value={newUserForm.name}
                                onChange={e => setNewUserForm({ ...newUserForm, name: e.target.value })}
                                placeholder="Display name"
                                style={inputStyle}
                            />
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

            {/* COMMON DEFAULT PASSWORD ASSIGNMENT BAR */}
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
                            Assign Common Default Password (Optional Bulk Override)
                        </strong>
                        <div style={{ fontSize: '0.8rem', color: palette.textMuted }}>
                            Assign one default password set by you to All Logins, a specific Role, or checked rows across the page tables below.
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

            {/* SEARCH & ROLE FILTER */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', alignItems: 'center' }}>
                <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search across all pages by username, role, department..."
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

            {/* PAGE-WISE PORTAL TABLES */}
            <div style={{ display: 'grid', gap: '1.25rem' }}>
                {groupedSections.map(section => {
                    const sectionAllSelected = section.users.length > 0 && section.users.every(u => selectedIds.includes(u._id));
                    return (
                        <div
                            key={section.portalKey}
                            style={{
                                borderRadius: '12px',
                                border: `1px solid ${palette.border}`,
                                background: palette.cardBg,
                                overflow: 'hidden'
                            }}
                        >
                            {/* Section Header */}
                            <div style={{
                                padding: '0.9rem 1.1rem',
                                background: palette.subCardBg,
                                borderBottom: `1px solid ${palette.border}`,
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: '0.6rem'
                            }}>
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                                        <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: palette.textMain }}>
                                            {section.title}
                                        </h3>
                                        <span style={{
                                            padding: '2px 9px',
                                            borderRadius: '999px',
                                            fontSize: '0.74rem',
                                            fontWeight: 700,
                                            background: palette.primarySoft,
                                            color: palette.primaryText
                                        }}>
                                            {section.users.length} login{section.users.length === 1 ? '' : 's'}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: '0.76rem', color: palette.textMuted, marginTop: '0.2rem' }}>
                                        {section.subtitle} &bull; <span style={{ fontFamily: 'monospace', color: palette.primaryText }}>{section.routes}</span>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => openAddForPortal(section.portalKey)}
                                    style={{
                                        padding: '0.42rem 0.85rem',
                                        borderRadius: '7px',
                                        border: `1px solid ${palette.primary}`,
                                        background: palette.primarySoft,
                                        color: palette.primaryText,
                                        fontWeight: 700,
                                        fontSize: '0.8rem',
                                        cursor: 'pointer'
                                    }}
                                >
                                    + Add {section.title} Login
                                </button>
                            </div>

                            {/* Section Table: Username | Password | Role | Department | Reset | Delete */}
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '880px' }}>
                                    <thead>
                                        <tr style={{ textAlign: 'left', background: palette.tableHeadBg }}>
                                            <th style={{ padding: '0.7rem 0.75rem', width: '38px' }}>
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select all users in ${section.title}`}
                                                    checked={sectionAllSelected}
                                                    onChange={(e) => {
                                                        if (e.target.checked) {
                                                            const merged = new Set([...selectedIds, ...section.users.map(u => u._id)]);
                                                            setSelectedIds(Array.from(merged));
                                                        } else {
                                                            const secSet = new Set(section.users.map(u => u._id));
                                                            setSelectedIds(prev => prev.filter(id => !secSet.has(id)));
                                                        }
                                                    }}
                                                />
                                            </th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '210px' }}>Username</th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '240px' }}>Password</th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '165px' }}>Role</th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '210px' }}>Department</th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '105px' }}>Reset</th>
                                            <th style={{ padding: '0.7rem 0.75rem', fontSize: '0.82rem', width: '95px' }}>Delete</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {section.users.length === 0 ? (
                                            <tr>
                                                <td colSpan="7" style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.84rem', color: palette.textMuted }}>
                                                    No accounts in {section.title}. Click &quot;+ Add {section.title} Login&quot; above to add one.
                                                </td>
                                            </tr>
                                        ) : (
                                            section.users.map(userObj => {
                                                const draft = drafts[userObj._id] || {
                                                    username: userObj.username || '',
                                                    email: userObj.email || '',
                                                    name: userObj.name || '',
                                                    role: userObj.role || 'student',
                                                    department: userObj.department || '',
                                                    portalKey: section.portalKey,
                                                    isApproved: userObj.isApproved !== false,
                                                    password: ''
                                                };
                                                const isDirty = Boolean(getSingleRowDiff(userObj, draft));
                                                const isPwdVisible = Boolean(showRowPasswords[userObj._id]);

                                                return (
                                                    <tr
                                                        key={userObj._id}
                                                        style={{
                                                            borderBottom: `1px solid ${palette.border}`,
                                                            background: isDirty ? palette.dirtyBg : 'transparent'
                                                        }}
                                                    >
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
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

                                                        {/* Username */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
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
                                                            {(userObj.name || userObj.email) && (
                                                                <div style={{ fontSize: '0.72rem', color: palette.textMuted, marginTop: '0.2rem' }}>
                                                                    {userObj.name || userObj.email}
                                                                </div>
                                                            )}
                                                        </td>

                                                        {/* Password */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
                                                            <div style={{ display: 'flex', gap: '0.3rem' }}>
                                                                <input
                                                                    type={isPwdVisible ? 'text' : 'password'}
                                                                    value={draft.password}
                                                                    onChange={e => updateDraftField(userObj._id, 'password', e.target.value)}
                                                                    placeholder="Enter new password"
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
                                                                        fontSize: '0.74rem',
                                                                        cursor: 'pointer'
                                                                    }}
                                                                >
                                                                    {isPwdVisible ? 'Hide' : 'Show'}
                                                                </button>
                                                            </div>
                                                            {userObj.passwordUpdatedByAdmin && (
                                                                <div style={{ fontSize: '0.7rem', color: palette.successText, marginTop: '0.2rem', fontWeight: 600 }}>
                                                                    Custom password active
                                                                </div>
                                                            )}
                                                        </td>

                                                        {/* Role */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
                                                            <select
                                                                value={draft.role}
                                                                onChange={e => updateDraftField(userObj._id, 'role', e.target.value)}
                                                                aria-label={`Role for ${userObj.username}`}
                                                                style={{ ...inputStyle, padding: '0.45rem 0.5rem' }}
                                                            >
                                                                {USER_ROLE_OPTIONS.map(opt => (
                                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                                ))}
                                                            </select>
                                                        </td>

                                                        {/* Department */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
                                                            <select
                                                                value={draft.department}
                                                                onChange={e => updateDraftField(userObj._id, 'department', e.target.value)}
                                                                aria-label={`Department for ${userObj.username}`}
                                                                style={{ ...inputStyle, padding: '0.45rem 0.5rem' }}
                                                            >
                                                                <option value="">None / General</option>
                                                                {departmentOptions.map(deptName => (
                                                                    <option key={deptName} value={deptName}>{deptName}</option>
                                                                ))}
                                                            </select>
                                                        </td>

                                                        {/* Reset */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
                                                            <button
                                                                type="button"
                                                                disabled={savingRowId === userObj._id}
                                                                onClick={() => handleResetOrSaveRow(userObj)}
                                                                style={{
                                                                    width: '100%',
                                                                    padding: '0.45rem 0.65rem',
                                                                    borderRadius: '6px',
                                                                    border: 'none',
                                                                    background: isDirty ? '#10b981' : '#2563eb',
                                                                    color: '#ffffff',
                                                                    fontWeight: 700,
                                                                    fontSize: '0.78rem',
                                                                    cursor: 'pointer'
                                                                }}
                                                            >
                                                                {savingRowId === userObj._id ? 'Saving...' : (isDirty ? 'Save / Reset' : 'Reset')}
                                                            </button>
                                                        </td>

                                                        {/* Delete */}
                                                        <td style={{ padding: '0.7rem 0.75rem' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteRow(userObj)}
                                                                style={{
                                                                    width: '100%',
                                                                    padding: '0.45rem 0.65rem',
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
                })}
            </div>
        </div>
    );
};

export default SinglePageUserManager;
