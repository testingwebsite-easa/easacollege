import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import API_BASE_URL from '../../api';
import '../../styles/Dashboards.css';
import { departments as staticDepartments } from '../../data/departmentsData';
import { FaUsers, FaUserCheck, FaUserTimes, FaFilePdf, FaUpload, FaTrash, FaEye, FaBookOpen, FaEnvelope, FaGraduationCap, FaBars, FaTimes, FaCertificate } from 'react-icons/fa';
import DepartmentManager from '../../components/DepartmentManager';
import CertificateCollectionAdmin from '../../components/CertificateCollectionAdmin';
import {
    USER_ROLE_OPTIONS,
    getCurrentAdminIdentity,
    filterUsersList,
    getBulkTargetUsers,
    updateUserAccount,
    deleteUserAccount,
    assignBulkDefaultPassword
} from '../../utils/userAdmin';

const AdminDashboard = () => {
    const { user, logout, token } = useAuth();
    const [pendingUsers, setPendingUsers] = useState([]);
    const [allUsers, setAllUsers] = useState([]);
    const [activeTab, setActiveTab] = useState('pending');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    // User Creation States
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [createUserData, setCreateUserData] = useState({
        username: '',
        email: '',
        password: '',
        role: 'student',
        name: '',
        phone: '',
        department: '',
        employeeId: '',
        studentId: ''
    });
    const [createLoading, setCreateLoading] = useState(false);
    const [showCreatePassword, setShowCreatePassword] = useState(false);

    // Password & User Update States
    const [userSearch, setUserSearch] = useState('');
    const [userRoleFilter, setUserRoleFilter] = useState('all');
    const [selectedUserIds, setSelectedUserIds] = useState([]);
    const [bulkPasswordForm, setBulkPasswordForm] = useState({
        password: '',
        scope: 'all',
        role: 'student',
        excludeCurrentUser: false
    });
    const [showBulkPassword, setShowBulkPassword] = useState(false);
    const [bulkPasswordSaving, setBulkPasswordSaving] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [editUserForm, setEditUserForm] = useState({
        name: '',
        email: '',
        username: '',
        role: 'student',
        department: '',
        password: '',
        isApproved: true
    });
    const [showEditPassword, setShowEditPassword] = useState(false);
    const [editUserSaving, setEditUserSaving] = useState(false);

    // Department Management States
    const [departmentsList, setDepartmentsList] = useState([]);
    const [deptLoading, setDeptLoading] = useState(false);
    const [selectedDeptSlug, setSelectedDeptSlug] = useState("");
    const [selectedDept, setSelectedDept] = useState(null);
    const [subTab, setSubTab] = useState("vision"); // 'vision', 'mission', 'po', 'peo', 'pso'

    // Admissions & Enquiries States
    const [admissions, setAdmissions] = useState([]);
    const [enquiries, setEnquiries] = useState([]);
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Form editing states
    const [visionText, setVisionText] = useState("");
    const [newPointText, setNewPointText] = useState("");
    const [editingIndex, setEditingIndex] = useState(-1);
    const [editingText, setEditingText] = useState("");

    // Fetch all departments from database
    const fetchDepartments = async () => {
        setDeptLoading(true);
        try {
            const response = await fetch(`${API_BASE_URL}/api/departments`);
            if (!response.ok) throw new Error('Failed to fetch departments');
            const data = await response.json();
            setDepartmentsList(data);
            
            // Set initial selected department
            if (data.length > 0) {
                const current = selectedDeptSlug 
                    ? data.find(d => d.slug === selectedDeptSlug) 
                    : data[0];
                const activeDept = current || data[0];
                setSelectedDeptSlug(activeDept.slug);
                setSelectedDept(activeDept);
                setVisionText(activeDept.vision || "");
            }
        } catch (err) {
            console.error("Error fetching departments:", err);
            setError("Failed to load departments from database.");
        } finally {
            setDeptLoading(false);
        }
    };

    // Load departments when tab changes
    useEffect(() => {
        if (activeTab === 'syllabus' || activeTab === 'departments') {
            fetchDepartments();
        }
    }, [activeTab]);

    // Fetch admissions/enquiries when tab changes
    useEffect(() => {
        if (activeTab === 'admissions') {
            fetchAdmissions();
        } else if (activeTab === 'enquiries') {
            fetchEnquiries();
        }
    }, [activeTab]);

    // Handle department selector change
    const handleDeptChange = (slug) => {
        setSelectedDeptSlug(slug);
        const dept = departmentsList.find(d => d.slug === slug);
        if (dept) {
            setSelectedDept(dept);
            setVisionText(dept.vision || "");
            setEditingIndex(-1);
            setEditingText("");
            setNewPointText("");
        }
    };

    // Save general department changes (Vision or Points array)
    const saveDepartmentField = async (fieldName, updatedValue) => {
        if (!selectedDept) return;
        
        try {
            const response = await fetch(`${API_BASE_URL}/api/departments/${selectedDept._id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ [fieldName]: updatedValue })
            });

            if (!response.ok) throw new Error('Failed to update department');
            
            const updatedDept = await response.json();
            
            // Update local state
            setSelectedDept(updatedDept);
            setDepartmentsList(prev => prev.map(d => d._id === updatedDept._id ? updatedDept : d));
            setSuccessMessage("Department details updated successfully!");
            setTimeout(() => setSuccessMessage(""), 3000);
        } catch (err) {
            setError("Failed to update department: " + err.message);
            setTimeout(() => setError(""), 4000);
        }
    };

    // Add point to array fields (mission, po, peo, pso)
    const handleAddPoint = (e) => {
        e.preventDefault();
        if (!newPointText.trim() || !selectedDept) return;

        const currentPoints = Array.isArray(selectedDept[subTab]) ? [...selectedDept[subTab]] : [];
        const updatedPoints = [...currentPoints, newPointText.trim()];
        
        saveDepartmentField(subTab, updatedPoints);
        setNewPointText("");
    };

    // Edit point inline
    const handleStartEdit = (index, text) => {
        setEditingIndex(index);
        setEditingText(text);
    };

    const handleSaveEdit = (index) => {
        if (!editingText.trim() || !selectedDept) return;
        
        const currentPoints = Array.isArray(selectedDept[subTab]) ? [...selectedDept[subTab]] : [];
        currentPoints[index] = editingText.trim();
        
        saveDepartmentField(subTab, currentPoints);
        setEditingIndex(-1);
        setEditingText("");
    };

    // Delete point from array
    const handleDeletePoint = (index) => {
        if (!window.confirm("Are you sure you want to delete this point?") || !selectedDept) return;
        
        const currentPoints = Array.isArray(selectedDept[subTab]) ? [...selectedDept[subTab]] : [];
        currentPoints.splice(index, 1);
        
        saveDepartmentField(subTab, currentPoints);
    };

    // Reorder points
    const handleMovePoint = (index, direction) => {
        if (!selectedDept) return;
        const currentPoints = Array.isArray(selectedDept[subTab]) ? [...selectedDept[subTab]] : [];
        const targetIndex = index + direction;
        
        if (targetIndex < 0 || targetIndex >= currentPoints.length) return;
        
        // Swap
        const temp = currentPoints[index];
        currentPoints[index] = currentPoints[targetIndex];
        currentPoints[targetIndex] = temp;
        
        saveDepartmentField(subTab, currentPoints);
    };

    // Admissions API Call Handlers
    const fetchAdmissions = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/admissions`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) throw new Error('Failed to fetch admissions');
            const data = await response.json();
            setAdmissions(data);
        } catch (err) {
            console.error("Error fetching admissions:", err);
            setError("Failed to load admissions.");
        }
    };

    const handleUpdateAdmissionStatus = async (id, newStatus) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/admissions/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });
            if (!response.ok) throw new Error('Failed to update admission status');
            setAdmissions(prev => prev.map(a => a._id === id ? { ...a, status: newStatus } : a));
            setSuccessMessage("Admission status updated successfully!");
            setTimeout(() => setSuccessMessage(""), 3000);
        } catch (err) {
            console.error("Error updating admission:", err);
            setError(err.message);
            setTimeout(() => setError(""), 4000);
        }
    };

    const handleDeleteAdmission = async (id) => {
        if (!window.confirm("Are you sure you want to delete this admission record?")) return;
        try {
            const response = await fetch(`${API_BASE_URL}/api/admissions/${id}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) throw new Error('Failed to delete admission record');
            setAdmissions(prev => prev.filter(a => a._id !== id));
            setSuccessMessage("Admission record deleted successfully!");
            setTimeout(() => setSuccessMessage(""), 3000);
        } catch (err) {
            console.error("Error deleting admission:", err);
            setError(err.message);
            setTimeout(() => setError(""), 4000);
        }
    };

    const handleExportAdmissions = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/admissions/export`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) throw new Error('Failed to export admissions');
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `admissions_${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (error) {
            console.error('Download error:', error);
            setError('Failed to download CSV');
            setTimeout(() => setError(""), 4000);
        }
    };

    // Enquiries API Call Handlers
    const fetchEnquiries = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/enquiry`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) throw new Error('Failed to fetch enquiries');
            const data = await response.json();
            setEnquiries(data);
        } catch (err) {
            console.error("Error fetching enquiries:", err);
            setError("Failed to load enquiries.");
        }
    };

    const handleUpdateEnquiryStatus = async (id, newStatus) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/enquiry/${id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });
            if (!response.ok) throw new Error('Failed to update enquiry status');
            setEnquiries(prev => prev.map(e => e._id === id ? { ...e, status: newStatus } : e));
            setSuccessMessage("Enquiry status updated successfully!");
            setTimeout(() => setSuccessMessage(""), 3000);
        } catch (err) {
            console.error("Error updating enquiry:", err);
            setError(err.message);
            setTimeout(() => setError(""), 4000);
        }
    };

    const handleDeleteEnquiry = async (id) => {
        if (!window.confirm("Are you sure you want to delete this enquiry?")) return;
        try {
            const response = await fetch(`${API_BASE_URL}/api/enquiry/${id}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            if (!response.ok) throw new Error('Failed to delete enquiry');
            setEnquiries(prev => prev.filter(e => e._id !== id));
            setSuccessMessage("Enquiry deleted successfully!");
            setTimeout(() => setSuccessMessage(""), 3000);
        } catch (err) {
            console.error("Error deleting enquiry:", err);
            setError(err.message);
            setTimeout(() => setError(""), 4000);
        }
    };

    useEffect(() => {
        fetchPendingApprovals();
        fetchAllUsers();
        fetchAdmissions();
        fetchEnquiries();
    }, []);

    const fetchPendingApprovals = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/pending-approvals`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) throw new Error('Failed to fetch pending approvals');
            const data = await response.json();
            setPendingUsers(data.pendingUsers);
            setError('');
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const fetchAllUsers = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/users`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) throw new Error('Failed to fetch users');
            const data = await response.json();
            setAllUsers(data);
        } catch (err) {
            console.error(err);
        }
    };

    const approveUser = async (userId) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/approve-user/${userId}`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) throw new Error('Failed to approve user');
            
            setSuccessMessage('User approved successfully!');
            fetchPendingApprovals();
            fetchAllUsers();
            
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err) {
            setError(err.message);
        }
    };

    const rejectUser = async (userId) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/reject-user/${userId}`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) throw new Error('Failed to reject user');
            
            setSuccessMessage('User rejected successfully!');
            fetchPendingApprovals();
            fetchAllUsers();
            
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err) {
            setError(err.message);
        }
    };

    const handleLogout = () => {
        logout();
    };

    const handleCreateUserChange = (e) => {
        const { name, value } = e.target;
        if (name === 'phone') {
            const digitsOnly = value.replace(/\D/g, '').slice(0, 10);
            setCreateUserData({ ...createUserData, phone: digitsOnly });
        } else {
            setCreateUserData({ ...createUserData, [name]: value });
        }
        setError('');
    };

    const handleCreateUser = async (e) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');

        if (createUserData.password.length < 6) {
            setError('Password must be at least 6 characters long');
            return;
        }

        if (createUserData.phone && createUserData.phone.replace(/\D/g, '').length !== 10) {
            setError('Phone number must be exactly 10 digits');
            return;
        }

        setCreateLoading(true);

        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/admin-create-user`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(createUserData)
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.error || 'Failed to create user');
            }

            setSuccessMessage('User created successfully!');
            setShowCreateForm(false);
            setCreateUserData({
                username: '',
                email: '',
                password: '',
                role: 'student',
                name: '',
                phone: '',
                department: '',
                employeeId: '',
                studentId: ''
            });

            // Refresh user list
            fetchAllUsers();
            
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setCreateLoading(false);
        }
    };

    const handleOpenEditUser = (targetUser) => {
        setError('');
        setSuccessMessage('');
        setEditingUser(targetUser);
        setEditUserForm({
            name: targetUser.name || '',
            email: targetUser.email || '',
            username: targetUser.username || '',
            role: targetUser.role || 'student',
            department: targetUser.department || '',
            password: '',
            isApproved: targetUser.isApproved !== false
        });
        setShowEditPassword(false);
    };

    const handleSaveUserEdit = async (e) => {
        e.preventDefault();
        if (!editingUser) return;
        setError('');
        setSuccessMessage('');

        if (editUserForm.password && editUserForm.password.trim().length < 4) {
            setError('New password must be at least 4 characters long');
            return;
        }

        const payload = {
            name: editUserForm.name,
            email: editUserForm.email,
            username: editUserForm.username,
            role: editUserForm.role,
            department: editUserForm.department,
            isApproved: editUserForm.isApproved
        };
        if (editUserForm.password && editUserForm.password.trim() !== '') {
            payload.password = editUserForm.password;
        }

        setEditUserSaving(true);
        try {
            await updateUserAccount(editingUser._id, payload, token);
            setSuccessMessage(
                payload.password
                    ? `Password and details updated for "${editUserForm.username || editingUser.username}"!`
                    : `Account details updated for "${editUserForm.username || editingUser.username}"!`
            );
            setEditingUser(null);
            setShowEditPassword(false);
            await Promise.all([fetchAllUsers(), fetchPendingApprovals()]);
            setTimeout(() => setSuccessMessage(''), 4000);
        } catch (err) {
            setError(err.message || 'Failed to update user');
        } finally {
            setEditUserSaving(false);
        }
    };

    const handleDeleteUser = async (targetUser) => {
        if (!window.confirm(`Are you sure you want to delete user "${targetUser.username}"?`)) return;
        setError('');
        setSuccessMessage('');
        try {
            await deleteUserAccount(targetUser._id, token);
            setAllUsers(prev => prev.filter(u => u._id !== targetUser._id));
            setSelectedUserIds(prev => prev.filter(id => id !== targetUser._id));
            setSuccessMessage(`User "${targetUser.username}" deleted successfully.`);
            setTimeout(() => setSuccessMessage(''), 3000);
        } catch (err) {
            setError(err.message || 'Failed to delete user');
        }
    };

    const handleBulkPasswordAssign = async (e) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');

        if (!bulkPasswordForm.password || bulkPasswordForm.password.trim().length < 4) {
            setError('Default password must be at least 4 characters long');
            return;
        }

        const currentIdentity = getCurrentAdminIdentity(token, user);
        const targetUsers = getBulkTargetUsers(allUsers, {
            scope: bulkPasswordForm.scope,
            role: bulkPasswordForm.role,
            selectedIds: selectedUserIds,
            excludeCurrentUser: bulkPasswordForm.excludeCurrentUser,
            currentIdentity
        });

        if (targetUsers.length === 0) {
            setError('No matching accounts selected for default password assignment.');
            return;
        }

        const scopeLabel = bulkPasswordForm.scope === 'all'
            ? 'ALL logins'
            : bulkPasswordForm.scope === 'role'
                ? `all "${bulkPasswordForm.role}" logins`
                : `${targetUsers.length} selected login(s)`;

        if (!window.confirm(`Assign this password to ${scopeLabel} (${targetUsers.length} account(s))?`)) {
            return;
        }

        setBulkPasswordSaving(true);
        try {
            const result = await assignBulkDefaultPassword({
                password: bulkPasswordForm.password,
                scope: bulkPasswordForm.scope,
                role: bulkPasswordForm.role,
                userIds: selectedUserIds,
                excludeCurrentUser: bulkPasswordForm.excludeCurrentUser
            }, token);

            setBulkPasswordForm(prev => ({ ...prev, password: '' }));
            setShowBulkPassword(false);
            if (bulkPasswordForm.scope === 'selected') {
                setSelectedUserIds([]);
            }
            await fetchAllUsers();
            setSuccessMessage(result.message || `Default password assigned to ${targetUsers.length} login(s)!`);
            setTimeout(() => setSuccessMessage(''), 4000);
        } catch (err) {
            setError(err.message || 'Failed to assign default password');
        } finally {
            setBulkPasswordSaving(false);
        }
    };

    return (
        <div className="admin-container">
            {/* Mobile Sidebar Toggle */}
            <button
                className="hide-on-desktop"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                style={{
                    position: 'fixed', bottom: '20px', right: '20px', zIndex: 100,
                    background: '#667eea', color: 'white', border: 'none',
                    borderRadius: '50%', width: '50px', height: '50px',
                    boxShadow: '0 4px 10px rgba(0,0,0,0.3)', fontSize: '1.5rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer'
                }}
            >
                {sidebarOpen ? <FaTimes /> : <FaBars />}
            </button>

            <div className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
                <div className="admin-sidebar-header">
                    <h1 className="text-gradient" style={{ fontSize: '1.5rem', marginBottom: '0.5rem', fontWeight: 'bold' }}>Admin Panel</h1>
                    <a href="/" style={{ fontSize: '0.9rem', color: '#666', textDecoration: 'none' }}>&larr; Back to Website</a>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginBottom: '1rem', width: '100%' }}>
                    <button
                        className={`admin-tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('pending'); setSidebarOpen(false); }}
                    >
                        <FaUserCheck /> Pending Approvals ({pendingUsers.length})
                    </button>
                    <button
                        className={`admin-tab-btn ${activeTab === 'users' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('users'); setSidebarOpen(false); }}
                    >
                        <FaUsers /> All Users ({allUsers.length})
                    </button>
                    <button
                        className={`admin-tab-btn ${activeTab === 'departments' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('departments'); setSidebarOpen(false); }}
                    >
                        <FaBookOpen /> Syllabus & Departments
                    </button>
                    <button
                        className={`admin-tab-btn ${activeTab === 'certificates' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('certificates'); setSidebarOpen(false); }}
                    >
                        <FaCertificate /> Certificate Collection
                    </button>

                    <div style={{ margin: '1rem 0 0.5rem 0', borderTop: '1px solid #e2e8f0', paddingTop: '0.8rem' }}>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#94a3b8', fontWeight: 'bold', padding: '0 0.5rem' }}>Admin Portals</span>
                    </div>
                    <a
                        href="/admin/syllabus"
                        className="admin-tab-btn"
                        style={{ color: '#4f46e5', background: 'rgba(99, 102, 241, 0.08)', textDecoration: 'none', fontWeight: '600' }}
                    >
                        📖 Syllabus Admin (/admin/syllabus)
                    </a>
                </div>
            </div>

            <div className="admin-main">
                {/* Header Actions */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '10px' }}>
                    <h2 style={{ fontSize: '2rem', margin: 0 }} className="text-gradient">
                        {activeTab === 'pending' && 'Pending User Approvals'}
                        {activeTab === 'users' && 'User Account Directory'}
                        {activeTab === 'departments' && 'Curriculum & Department Data Manager'}
                        {activeTab === 'certificates' && 'Certificate Collection Management'}
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <a
                            href="/admin/syllabus"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                                color: 'white',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                textDecoration: 'none',
                                fontSize: '0.85rem',
                                fontWeight: '700'
                            }}
                        >
                            📖 Syllabus Portal
                        </a>
                        <span className="user-info" style={{ color: '#333', background: '#eef2f6' }}>{user?.username}</span>
                        <button
                            onClick={handleLogout}
                            style={{ background: 'transparent', color: '#764ba2', border: '1px solid #764ba2', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontWeight: '600' }}
                        >
                            Logout
                        </button>
                    </div>
                </div>

                {error && <div className="alert alert-error">{error}</div>}
                {successMessage && <div className="alert alert-success">{successMessage}</div>}

                {/* Statistics Cards */}
                {(activeTab === 'pending' || activeTab === 'users') && (
                    <div className="dashboard-stats" style={{ padding: '0 0 20px 0', margin: '0' }}>
                        <div className="stat-card">
                            <h3>Total Users</h3>
                            <p className="stat-number">{allUsers.length}</p>
                        </div>
                        <div className="stat-card">
                            <h3>Pending Approvals</h3>
                            <p className="stat-number" style={{ color: '#ff6b6b' }}>{pendingUsers.length}</p>
                        </div>
                        <div className="stat-card">
                            <h3>Approved Users</h3>
                            <p className="stat-number" style={{ color: '#51cf66' }}>
                                {allUsers.filter(u => u.isApproved).length}
                            </p>
                        </div>
                    </div>
                )}

                {/* Tab Content */}
                <div className="dashboard-content" style={{ padding: '0' }}>
                    {loading ? (
                        <div className="loading">Loading...</div>
                    ) : activeTab === 'pending' ? (
                        <div className="tab-content">
                            <h2>Pending User Approvals</h2>
                            {pendingUsers.length === 0 ? (
                                <p className="no-data">No pending approvals</p>
                            ) : (
                                <div className="users-table">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>Name</th>
                                                <th>Username</th>
                                                <th>Email</th>
                                                <th>Role</th>
                                                <th>Department</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pendingUsers.map(user => (
                                                <tr key={user._id}>
                                                    <td>{user.name}</td>
                                                    <td>{user.username}</td>
                                                    <td>{user.email}</td>
                                                    <td><span className="role-badge">{user.role}</span></td>
                                                    <td>{user.department || '-'}</td>
                                                    <td>
                                                        <button
                                                            className="btn btn-success"
                                                            onClick={() => approveUser(user._id)}
                                                        >
                                                            Approve
                                                        </button>
                                                        <button
                                                            className="btn btn-danger"
                                                            onClick={() => rejectUser(user._id)}
                                                        >
                                                            Reject
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    ) : activeTab === 'users' ? (() => {
                        const filteredUsers = filterUsersList(allUsers, {
                            search: userSearch,
                            roleFilter: userRoleFilter
                        });
                        const currentIdentity = getCurrentAdminIdentity(token, user);
                        const bulkTargetCount = getBulkTargetUsers(allUsers, {
                            scope: bulkPasswordForm.scope,
                            role: bulkPasswordForm.role,
                            selectedIds: selectedUserIds,
                            excludeCurrentUser: bulkPasswordForm.excludeCurrentUser,
                            currentIdentity
                        }).length;
                        const allFilteredSelected = filteredUsers.length > 0 && filteredUsers.every(u => selectedUserIds.includes(u._id));

                        return (
                        <div className="tab-content">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
                                <div>
                                    <h2 style={{ margin: 0 }}>All Users &amp; Password Management</h2>
                                    <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#64748b' }}>
                                        Update individual user passwords or assign an admin-defined default password across logins.
                                    </p>
                                </div>
                                {!showCreateForm && (
                                    <button className="btn btn-primary" onClick={() => setShowCreateForm(true)}>
                                        + Add New User
                                    </button>
                                )}
                            </div>

                            {showCreateForm && (
                                <form onSubmit={handleCreateUser} className="syllabus-form" style={{ marginBottom: '30px', border: '1px solid #e0e0e0' }}>
                                    <h3 style={{ margin: '0 0 20px 0', color: '#333' }}>Create New User Account</h3>
                                    
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Full Name *</label>
                                            <input
                                                type="text"
                                                name="name"
                                                placeholder="Enter full name"
                                                value={createUserData.name}
                                                onChange={handleCreateUserChange}
                                                required
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Email Address *</label>
                                            <input
                                                type="email"
                                                name="email"
                                                placeholder="Enter email address"
                                                value={createUserData.email}
                                                onChange={handleCreateUserChange}
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="form-row" style={{ marginTop: '15px' }}>
                                        <div className="form-group">
                                            <label>Username *</label>
                                            <input
                                                type="text"
                                                name="username"
                                                placeholder="Choose a username"
                                                value={createUserData.username}
                                                onChange={handleCreateUserChange}
                                                required
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Role *</label>
                                            <select
                                                name="role"
                                                value={createUserData.role}
                                                onChange={handleCreateUserChange}
                                                required
                                            >
                                                {USER_ROLE_OPTIONS.map(opt => (
                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div className="form-row" style={{ marginTop: '15px' }}>
                                        <div className="form-group">
                                            <label>Password *</label>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <input
                                                    type={showCreatePassword ? 'text' : 'password'}
                                                    name="password"
                                                    placeholder="At least 6 characters"
                                                    value={createUserData.password}
                                                    onChange={handleCreateUserChange}
                                                    required
                                                    style={{ flex: 1 }}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary"
                                                    onClick={() => setShowCreatePassword(prev => !prev)}
                                                >
                                                    {showCreatePassword ? 'Hide' : 'Show'}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="form-group">
                                            <label>Phone Number</label>
                                            <input
                                                type="tel"
                                                name="phone"
                                                maxLength={10}
                                                pattern="[0-9]{10}"
                                                title="Please enter a 10-digit mobile number"
                                                placeholder="10-digit phone number"
                                                value={createUserData.phone}
                                                onChange={handleCreateUserChange}
                                            />
                                        </div>
                                    </div>

                                    <div className="form-row" style={{ marginTop: '15px' }}>
                                        {!['admin', 'superadmin', 'coe'].includes(createUserData.role) && (
                                            <div className="form-group">
                                                <label>Department *</label>
                                                <select
                                                    name="department"
                                                    value={createUserData.department}
                                                    onChange={handleCreateUserChange}
                                                    required
                                                >
                                                    <option value="">Select Department</option>
                                                    <optgroup label="Postgraduate (PG) Departments">
                                                        {staticDepartments.filter(d => d.type === 'PG').map(d => (
                                                            <option key={d.id} value={d.name}>{d.name} ({d.degree || 'PG'})</option>
                                                        ))}
                                                    </optgroup>
                                                    <optgroup label="Undergraduate (UG) Departments">
                                                        {staticDepartments.filter(d => d.type !== 'PG').map(d => (
                                                            <option key={d.id} value={d.name}>{d.name} (UG)</option>
                                                        ))}
                                                    </optgroup>
                                                </select>
                                            </div>
                                        )}

                                        {createUserData.role === 'staff' && (
                                            <div className="form-group">
                                                <label>Employee ID *</label>
                                                <input
                                                    type="text"
                                                    name="employeeId"
                                                    placeholder="Enter employee ID"
                                                    value={createUserData.employeeId}
                                                    onChange={handleCreateUserChange}
                                                    required
                                                />
                                            </div>
                                        )}

                                        {createUserData.role === 'student' && (
                                            <div className="form-group">
                                                <label>Student ID *</label>
                                                <input
                                                    type="text"
                                                    name="studentId"
                                                    placeholder="Enter student ID"
                                                    value={createUserData.studentId}
                                                    onChange={handleCreateUserChange}
                                                    required
                                                />
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', gap: '10px', marginTop: '25px' }}>
                                        <button type="submit" className="btn btn-success" disabled={createLoading}>
                                            {createLoading ? 'Creating User...' : 'Create User'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-secondary"
                                            onClick={() => {
                                                setShowCreateForm(false);
                                                setShowCreatePassword(false);
                                                setCreateUserData({
                                                    username: '',
                                                    email: '',
                                                    password: '',
                                                    role: 'student',
                                                    name: '',
                                                    phone: '',
                                                    department: '',
                                                    employeeId: '',
                                                    studentId: ''
                                                });
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </form>
                            )}

                            {/* ASSIGN DEFAULT PASSWORD CARD */}
                            <form
                                onSubmit={handleBulkPasswordAssign}
                                className="syllabus-form"
                                style={{ marginBottom: '24px', border: '1px solid #e2e8f0', background: '#f8fafc' }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
                                    <div>
                                        <h3 style={{ margin: 0, color: '#1e293b' }}>Assign Default Password for Logins (Admin Only)</h3>
                                        <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>
                                            Set a custom default password assigned by you only across all accounts, a role group, or checked rows.
                                        </p>
                                    </div>
                                    <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#dbeafe', color: '#1d4ed8', fontSize: '0.82rem', fontWeight: 600 }}>
                                        Target: {bulkTargetCount} of {allUsers.length} account(s)
                                    </span>
                                </div>

                                <div className="form-row">
                                    <div className="form-group">
                                        <label>Apply To</label>
                                        <select
                                            value={bulkPasswordForm.scope}
                                            onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, scope: e.target.value })}
                                        >
                                            <option value="all">All Logins (Every User)</option>
                                            <option value="role">Specific Role</option>
                                            <option value="selected">Selected Users ({selectedUserIds.length} checked)</option>
                                        </select>
                                    </div>

                                    {bulkPasswordForm.scope === 'role' && (
                                        <div className="form-group">
                                            <label>Target Role</label>
                                            <select
                                                value={bulkPasswordForm.role}
                                                onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, role: e.target.value })}
                                            >
                                                {USER_ROLE_OPTIONS.map(opt => (
                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    <div className="form-group">
                                        <label>Default Password (Min 4 Characters) *</label>
                                        <div style={{ display: 'flex', gap: '8px' }}>
                                            <input
                                                type={showBulkPassword ? 'text' : 'password'}
                                                value={bulkPasswordForm.password}
                                                onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, password: e.target.value })}
                                                placeholder="Enter default password to assign"
                                                minLength={4}
                                                required
                                                style={{ flex: 1 }}
                                            />
                                            <button
                                                type="button"
                                                className="btn btn-secondary"
                                                onClick={() => setShowBulkPassword(prev => !prev)}
                                            >
                                                {showBulkPassword ? 'Hide' : 'Show'}
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '14px' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', color: '#475569', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={bulkPasswordForm.excludeCurrentUser}
                                            onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, excludeCurrentUser: e.target.checked })}
                                        />
                                        Keep my currently logged-in account password unchanged
                                    </label>
                                    <button
                                        type="submit"
                                        className="btn btn-primary"
                                        disabled={bulkPasswordSaving || bulkTargetCount === 0}
                                    >
                                        {bulkPasswordSaving ? 'Assigning...' : `Assign Default Password (${bulkTargetCount})`}
                                    </button>
                                </div>
                            </form>

                            {/* SEARCH & ROLE FILTER */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '14px' }}>
                                <input
                                    type="text"
                                    value={userSearch}
                                    onChange={e => setUserSearch(e.target.value)}
                                    placeholder="Search by name, username, email, or department..."
                                    style={{ flex: '1 1 240px', padding: '10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                />
                                <select
                                    value={userRoleFilter}
                                    onChange={e => setUserRoleFilter(e.target.value)}
                                    style={{ padding: '10px 12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                >
                                    <option value="all">All Roles ({allUsers.length})</option>
                                    {USER_ROLE_OPTIONS.map(opt => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label} ({allUsers.filter(u => u.role === opt.value).length})
                                        </option>
                                    ))}
                                </select>
                                {selectedUserIds.length > 0 && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        onClick={() => setSelectedUserIds([])}
                                    >
                                        Clear Selected ({selectedUserIds.length})
                                    </button>
                                )}
                            </div>

                            {filteredUsers.length === 0 ? (
                                <p className="no-data">No matching users found</p>
                            ) : (
                                <div className="users-table">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th style={{ width: '40px' }}>
                                                    <input
                                                        type="checkbox"
                                                        aria-label="Select all filtered users"
                                                        checked={allFilteredSelected}
                                                        onChange={e => {
                                                            if (e.target.checked) {
                                                                const merged = new Set([...selectedUserIds, ...filteredUsers.map(u => u._id)]);
                                                                setSelectedUserIds(Array.from(merged));
                                                            } else {
                                                                const visibleIds = new Set(filteredUsers.map(u => u._id));
                                                                setSelectedUserIds(prev => prev.filter(id => !visibleIds.has(id)));
                                                            }
                                                        }}
                                                    />
                                                </th>
                                                <th>Name</th>
                                                <th>Username</th>
                                                <th>Email</th>
                                                <th>Role</th>
                                                <th>Department</th>
                                                <th>Status</th>
                                                <th>Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredUsers.map(u => (
                                                <tr key={u._id}>
                                                    <td>
                                                        <input
                                                            type="checkbox"
                                                            aria-label={`Select user ${u.username}`}
                                                            checked={selectedUserIds.includes(u._id)}
                                                            onChange={e => {
                                                                setSelectedUserIds(prev => e.target.checked
                                                                    ? [...prev, u._id]
                                                                    : prev.filter(id => id !== u._id)
                                                                );
                                                            }}
                                                        />
                                                    </td>
                                                    <td>{u.name || '-'}</td>
                                                    <td>
                                                        <div style={{ fontWeight: 600 }}>{u.username}</div>
                                                        {u.passwordUpdatedByAdmin && (
                                                            <span style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 600 }}>
                                                                Admin Password Set
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td>{u.email}</td>
                                                    <td><span className="role-badge">{u.role}</span></td>
                                                    <td>{u.department || '-'}</td>
                                                    <td>
                                                        <span className={`status-badge ${u.isApproved ? 'approved' : 'pending'}`}>
                                                            {u.isApproved ? 'Approved' : 'Pending'}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleOpenEditUser(u)}
                                                                style={{ background: '#059669', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '5px', cursor: 'pointer', fontSize: '0.8rem' }}
                                                            >
                                                                Set Password / Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteUser(u)}
                                                                style={{ background: '#dc2626', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '5px', cursor: 'pointer', fontSize: '0.8rem' }}
                                                            >
                                                                Delete
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* EDIT USER / UPDATE PASSWORD MODAL */}
                            {editingUser && (
                                <div
                                    style={{
                                        position: 'fixed',
                                        inset: 0,
                                        background: 'rgba(15, 23, 42, 0.55)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        zIndex: 1200,
                                        padding: '16px'
                                    }}
                                    onClick={() => setEditingUser(null)}
                                >
                                    <form
                                        onSubmit={handleSaveUserEdit}
                                        onClick={e => e.stopPropagation()}
                                        className="syllabus-form"
                                        style={{
                                            width: '100%',
                                            maxWidth: '520px',
                                            background: '#ffffff',
                                            borderRadius: '12px',
                                            padding: '24px',
                                            boxShadow: '0 20px 45px rgba(0,0,0,0.25)',
                                            margin: 0
                                        }}
                                    >
                                        <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>
                                            Update Account &amp; Password: {editingUser.username}
                                        </h3>
                                        <p style={{ margin: '0 0 18px', fontSize: '0.85rem', color: '#64748b' }}>
                                            Enter a new password to change this user&apos;s login password, or leave it blank to keep the current password.
                                        </p>

                                        <div className="form-row">
                                            <div className="form-group">
                                                <label>Username *</label>
                                                <input
                                                    type="text"
                                                    value={editUserForm.username}
                                                    onChange={e => setEditUserForm({ ...editUserForm, username: e.target.value })}
                                                    required
                                                />
                                            </div>
                                            <div className="form-group">
                                                <label>Full Name</label>
                                                <input
                                                    type="text"
                                                    value={editUserForm.name}
                                                    onChange={e => setEditUserForm({ ...editUserForm, name: e.target.value })}
                                                />
                                            </div>
                                        </div>

                                        <div className="form-row" style={{ marginTop: '12px' }}>
                                            <div className="form-group">
                                                <label>Email</label>
                                                <input
                                                    type="email"
                                                    value={editUserForm.email}
                                                    onChange={e => setEditUserForm({ ...editUserForm, email: e.target.value })}
                                                />
                                            </div>
                                            <div className="form-group">
                                                <label>Role</label>
                                                <select
                                                    value={editUserForm.role}
                                                    onChange={e => setEditUserForm({ ...editUserForm, role: e.target.value })}
                                                >
                                                    {USER_ROLE_OPTIONS.map(opt => (
                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="form-group" style={{ marginTop: '12px' }}>
                                            <label>Department</label>
                                            <select
                                                value={editUserForm.department}
                                                onChange={e => setEditUserForm({ ...editUserForm, department: e.target.value })}
                                            >
                                                <option value="">None / General Administration</option>
                                                {staticDepartments.map(d => (
                                                    <option key={d.id} value={d.name}>{d.name}</option>
                                                ))}
                                                {editUserForm.department && !staticDepartments.some(d => d.name === editUserForm.department) && (
                                                    <option value={editUserForm.department}>{editUserForm.department}</option>
                                                )}
                                            </select>
                                        </div>

                                        <div className="form-group" style={{ marginTop: '12px' }}>
                                            <label>New Password (leave blank to keep current)</label>
                                            <div style={{ display: 'flex', gap: '8px' }}>
                                                <input
                                                    type={showEditPassword ? 'text' : 'password'}
                                                    value={editUserForm.password}
                                                    onChange={e => setEditUserForm({ ...editUserForm, password: e.target.value })}
                                                    placeholder="Enter new password (min 4 chars)"
                                                    minLength={4}
                                                    style={{ flex: 1 }}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary"
                                                    onClick={() => setShowEditPassword(prev => !prev)}
                                                >
                                                    {showEditPassword ? 'Hide' : 'Show'}
                                                </button>
                                            </div>
                                        </div>

                                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px', fontSize: '0.9rem', cursor: 'pointer' }}>
                                            <input
                                                type="checkbox"
                                                checked={editUserForm.isApproved}
                                                onChange={e => setEditUserForm({ ...editUserForm, isApproved: e.target.checked })}
                                            />
                                            Account Approved (Can Log In)
                                        </label>

                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                                            <button type="button" className="btn btn-secondary" onClick={() => setEditingUser(null)}>
                                                Cancel
                                            </button>
                                            <button type="submit" className="btn btn-success" disabled={editUserSaving}>
                                                {editUserSaving ? 'Saving...' : 'Save Changes'}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}
                        </div>
                        );
                    })() : activeTab === 'departments' ? (
                        <div className="tab-content">
                            <h2>Department Data Manager</h2>
                            <DepartmentManager />
                        </div>
                    ) : activeTab === 'certificates' ? (
                        <div className="tab-content">
                            <CertificateCollectionAdmin token={token} lightTheme={true} />
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
};

export default AdminDashboard;
