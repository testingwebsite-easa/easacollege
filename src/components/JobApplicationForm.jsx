import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FaTimes, FaPlus, FaTrash, FaCheckCircle, FaCopy, FaSearch, FaCamera } from 'react-icons/fa';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import API_BASE_URL from '../api';

const JobApplicationForm = ({ isOpen, onClose, position = '', department = '', onTrackStatus }) => {
    // Theme Hook
    const { theme } = useTheme();
    const isDark = theme === 'dark';
    const { showToast } = useToast();

    const [loading, setLoading] = useState(false);
    const [resumeFile, setResumeFile] = useState(null);
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
    const [errors, setErrors] = useState({});
    const [submittedResult, setSubmittedResult] = useState(null);

    React.useEffect(() => {
        return () => {
            if (photoPreviewUrl) {
                URL.revokeObjectURL(photoPreviewUrl);
            }
        };
    }, [photoPreviewUrl]);

    // Update form data when props change or form opens
    React.useEffect(() => {
        if (isOpen) {
            setSubmittedResult(null);
            setFormData(prev => ({
                ...prev,
                designation: position || prev.designation,
                department: department || prev.department,
                position: position || prev.position
            }));
        }
    }, [isOpen, position, department]);

    // Initial State matching the PDF form
    const [formData, setFormData] = useState({
        // Job Details
        postAppliedFor: 'Teaching', // Teaching, Non-Teaching
        employmentType: [], // Regular, Contract, Visiting, Temporary
        otherEmploymentType: '',
        department: '',
        dateOfApplication: new Date().toISOString().split('T')[0],
        position: position || '',
        designation: position || '',

        // Personal Info
        fullName: '',
        gender: '',
        dob: '',
        age: '',
        maritalStatus: '',
        nationality: '',
        community: '',
        caste: '',
        aadhaarNo: '',
        panNo: '',
        mobileNo: '',
        email: '',
        presentAddress: '',
        permanentAddress: '',
        sameAsPresent: false,

        // Education
        education: [
            { level: 'SSLC', specialization: '', institution: '', year: '', percentage: '', class: '' },
            { level: 'HSC / Diploma', specialization: '', institution: '', year: '', percentage: '', class: '' },
            { level: 'UG Degree', specialization: '', institution: '', year: '', percentage: '', class: '' },
            { level: 'PG Degree', specialization: '', institution: '', year: '', percentage: '', class: '' },
            { level: 'Ph.D.', specialization: '', institution: '', year: '', percentage: '', class: '' }
        ],
        additionalQualifications: [], // NET, SET, GATE, SLET, PhD Guideship, AICTE-QIP
        otherAdditionalQualification: '',

        // Experience
        isFresher: false,
        teachingExperience: [],
        totalExperienceYears: '',

        industryExperience: [],

        // Salary
        lastDrawnSalary: '', // Gross
        expectedSalary: '',
        takeHomeSalary: '',
        preferredJoiningDate: '',

        // Skills
        softwareSkills: [], // MS Office, ERP, LMS, AI Tools, Others
        otherSoftwareSkill: '',
        languagesKnown: {
            tamil: { read: false, write: false, speak: false },
            english: { read: false, write: false, speak: false },
            others: ''
        },
        complianceExperience: [], // Autonomous, NAAC, NBA, ISO, Others

        // Academic Contributions
        publications: '',
        books: '',
        fdps: '', // Workshops/Training
        nptel: '',
        researchInterests: '',
        phdScholars: { guided: '', ongoing: '' },

        // General Info
        willingToWorkHolidays: '',
        disciplinaryProceedings: false,
        majorIllness: false,
        litigation: false,

        // References
        references: [
            { name: '', designation: '', organization: '', contact: '' },
            { name: '', designation: '', organization: '', contact: '' }
        ],

        // Declaration
        declaration: false
    });

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;

        if (type === 'checkbox') {
            if (name === 'employmentType' || name === 'softwareSkills' || name === 'additionalQualifications' || name === 'complianceExperience') {
                const currentArray = formData[name] || [];
                if (checked) {
                    setFormData({ ...formData, [name]: [...currentArray, value] });
                } else {
                    setFormData({ ...formData, [name]: currentArray.filter(item => item !== value) });
                }
            } else if (name === 'sameAsPresent') {
                setFormData(prev => ({
                    ...prev,
                    sameAsPresent: checked,
                    permanentAddress: checked ? prev.presentAddress : prev.permanentAddress
                }));
            } else if (name === 'isFresher') {
                setFormData(prev => ({
                    ...prev,
                    isFresher: checked,
                    // Clear experience fields if fresher is checked
                    teachingExperience: checked ? [] : prev.teachingExperience,
                    industryExperience: checked ? [] : prev.industryExperience,
                    totalExperienceYears: checked ? '' : prev.totalExperienceYears
                }));
            } else {
                setFormData({ ...formData, [name]: checked });
            }
        } else if (name === 'mobileNo') {
            const digitsOnly = value.replace(/\D/g, '').slice(0, 10);
            setFormData({ ...formData, mobileNo: digitsOnly });
            if (errors[name]) {
                setErrors({ ...errors, [name]: '' });
            }
        } else {
            setFormData({ ...formData, [name]: value });
            // Clear error when user types
            if (errors[name]) {
                setErrors({ ...errors, [name]: '' });
            }
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            if (file.type !== 'application/pdf') {
                showToast("Only PDF files are allowed for Resume / CV.", "warning", "Invalid File Type");
                e.target.value = null;
                setResumeFile(null);
                return;
            }
            setResumeFile(file);
        }
    };

    const clearPhotoSelection = () => {
        setPhotoFile(null);
        setPhotoPreviewUrl(prev => {
            if (prev) URL.revokeObjectURL(prev);
            return '';
        });
        const input = document.getElementById('applicant-photo-upload');
        if (input) input.value = '';
    };

    const handlePhotoChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const allowedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (!allowedImageTypes.includes(file.type)) {
            showToast("Please upload a JPG, PNG, or WEBP photo.", "warning", "Invalid Photo Format");
            e.target.value = null;
            clearPhotoSelection();
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            showToast("Applicant photo size must be 5 MB or less.", "warning", "Photo Too Large");
            e.target.value = null;
            clearPhotoSelection();
            return;
        }

        const nextPreview = URL.createObjectURL(file);
        setPhotoFile(file);
        setPhotoPreviewUrl(prev => {
            if (prev) URL.revokeObjectURL(prev);
            return nextPreview;
        });
        setErrors(prev => {
            if (!prev.photo) return prev;
            const copy = { ...prev };
            delete copy.photo;
            return copy;
        });
    };

    const handleEducationChange = (index, field, value) => {
        const updatedEducation = [...formData.education];
        updatedEducation[index][field] = value;
        setFormData({ ...formData, education: updatedEducation });
    };

    const handleReferenceChange = (index, field, value) => {
        const updatedRefs = [...formData.references];
        updatedRefs[index][field] = value;
        setFormData({ ...formData, references: updatedRefs });
    };

    // Experience Handlers
    const addTeachingExp = () => {
        setFormData({
            ...formData,
            teachingExperience: [...formData.teachingExperience, { institution: '', designation: '', from: '', to: '', experience: '' }]
        });
    };

    const handleTeachingExpChange = (index, field, value) => {
        const updated = [...formData.teachingExperience];
        updated[index][field] = value;
        setFormData({ ...formData, teachingExperience: updated });
    };

    const addIndustryExp = () => {
        setFormData({
            ...formData,
            industryExperience: [...formData.industryExperience, { organization: '', designation: '', nature: '', period: '', experience: '' }]
        });
    };

    const handleIndustryExpChange = (index, field, value) => {
        const updated = [...formData.industryExperience];
        updated[index][field] = value;
        setFormData({ ...formData, industryExperience: updated });
    };

    const validate = () => {
        const newErrors = {};

        // Applicant Name
        if (!formData.fullName?.trim()) {
            newErrors.fullName = "Full Name is required.";
            showToast("Please enter your Full Name.", "warning", "Missing: Full Name");
            setErrors(newErrors);
            return false;
        }

        // Email validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!formData.email?.trim()) {
            newErrors.email = "Email Address is required.";
            showToast("Please enter your Email Address.", "warning", "Missing: Email");
            setErrors(newErrors);
            return false;
        } else if (!emailRegex.test(formData.email)) {
            newErrors.email = "Please enter a valid email address.";
            showToast("Please enter a valid email address.", "warning", "Invalid Email");
            setErrors(newErrors);
            return false;
        }

        // Phone validation (exactly 10 digits)
        const cleanPhone = (formData.mobileNo || '').replace(/\D/g, '');
        if (!cleanPhone) {
            newErrors.mobileNo = "Mobile number is required.";
            showToast("Please enter your 10-digit Mobile Number.", "warning", "Missing: Mobile No");
            setErrors(newErrors);
            return false;
        } else if (cleanPhone.length !== 10) {
            newErrors.mobileNo = "Please enter a valid 10-digit mobile number.";
            showToast(`Mobile number has ${cleanPhone.length} digits. It must be exactly 10 digits.`, "warning", "Invalid Mobile No");
            setErrors(newErrors);
            return false;
        }

        // Applicant Photo (Mandatory)
        if (!photoFile) {
            newErrors.photo = "Passport-size photo is mandatory.";
            showToast("Please upload your Passport-size Photo (Mandatory).", "warning", "Missing: Photo");
            setErrors(newErrors);
            document.getElementById('applicant-photo-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return false;
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!validate()) {
            return;
        }

        // --- VALIDATION ---
        // 1. Fresher / Experience
        if (!formData.isFresher) {
            const expYears = parseFloat(formData.totalExperienceYears);
            if (isNaN(expYears) || expYears < 1) {
                showToast("Since you are not a fresher, Total Experience must be at least 1 year.", "warning", "Missing: Experience");
                return;
            }
        }

        // 2. Gender
        if (!formData.gender) {
            showToast("Please select your Gender.", "warning", "Missing: Gender");
            return;
        }

        // 3. Present Address
        if (!formData.presentAddress?.trim()) {
            showToast("Please enter your Present Residential Address.", "warning", "Missing: Address");
            return;
        }

        // 4. Education (SSLC, HSC, UG mandatory)
        const mandatoryEduLabels = ['SSLC (10th)', 'HSC / Diploma (12th)', 'UG Degree'];
        for (let i = 0; i < 3; i++) {
            const edu = formData.education[i];
            if (!edu.institution || !edu.year) {
                showToast(`Please fill ${mandatoryEduLabels[i]} Institution & Passing Year.`, "warning", `Missing: ${mandatoryEduLabels[i]}`);
                return;
            }
        }

        // 5. Salary
        if (!formData.expectedSalary?.trim()) {
            showToast("Please enter your Expected Monthly / Annual Salary.", "warning", "Missing: Expected Salary");
            return;
        }

        // 6. Resume
        if (!resumeFile) {
            showToast("Please upload your Resume / CV in PDF format.", "warning", "Missing: Resume / CV");
            return;
        }

        // 7. Declaration
        if (!formData.declaration) {
            showToast("Please check and accept the declaration checkbox to proceed.", "warning", "Declaration Required");
            return;
        }

        setLoading(true);

        try {
            const baseUrl = API_BASE_URL;

            // Create FormData for File Upload
            const submissionData = new FormData();
            submissionData.append('data', JSON.stringify(formData));
            submissionData.append('photo', photoFile);
            submissionData.append('resume', resumeFile);

            const response = await fetch(`${baseUrl}/api/job-applications`, {
                method: 'POST',
                // Content-Type header must NOT be set manually when using FormData
                body: submissionData,
            });

            // Check content type
            const contentType = response.headers.get("content-type");
            if (!contentType || !contentType.includes("application/json")) {
                const text = await response.text();
                console.error("Received non-JSON response:", text);
                throw new Error("Server Error: The backend returned an invalid response.");
            }

            const data = await response.json();

            if (data.success) {
                const assignedTrackingId = data.trackingId || data.data?.trackingId || '';
                clearPhotoSelection();
                setResumeFile(null);
                setSubmittedResult({
                    trackingId: assignedTrackingId,
                    fullName: formData.fullName,
                    position: formData.designation || formData.position || formData.postAppliedFor,
                    department: formData.department || 'General'
                });
                showToast(
                    assignedTrackingId
                        ? `Application submitted! Your Tracking ID is ${assignedTrackingId}`
                        : "Your job application has been submitted successfully!",
                    "success",
                    "Application Submitted!"
                );
            } else {
                throw new Error(data.message || "Submission failed");
            }
        } catch (error) {
            console.error(error);
            showToast("Failed to submit application: " + error.message, "error", "Submission Failed");
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    // --- Dynamic Styles ---
    const colors = {
        bg: isDark ? '#0f172a' : '#fff',
        text: isDark ? '#ffffff' : '#000000',
        muted: isDark ? '#cbd5e1' : '#4b5563',
        border: isDark ? '#334155' : '#e2e8f0',
        sectionBg: isDark ? '#1e293b' : '#fff',
        inputBg: isDark ? '#0f172a' : '#fff',
        inputBorder: isDark ? '#334155' : '#cbd5e1',
        thBg: isDark ? '#334155' : '#f1f5f9',
        hover: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
        checkboxBg: isDark ? 'rgba(255,255,255,0.05)' : '#f8fafc'
    };

    const sectionUploadHeaderStyle = {
        fontSize: '1.25rem',
        fontWeight: '700',
        color: isDark ? '#ffffff' : '#000000',
        marginBottom: '1.5rem',
        borderBottom: `2px solid ${colors.border}`,
        paddingBottom: '0.5rem'
    };

    const labelStyle = {
        display: 'block',
        fontSize: '0.9rem',
        fontWeight: '600',
        color: isDark ? '#ffffff' : '#000000',
        marginBottom: '0.4rem'
    };

    const inputStyle = {
        width: '100%',
        padding: '0.6rem 0.8rem',
        borderRadius: '6px',
        border: `1px solid ${colors.inputBorder}`,
        fontSize: '0.95rem',
        outline: 'none',
        background: colors.inputBg,
        color: colors.text,
        transition: 'border-color 0.2s'
    };

    const textareaStyle = {
        ...inputStyle,
        resize: 'vertical'
    };

    const thStyle = {
        padding: '0.75rem',
        border: `1px solid ${colors.border}`,
        fontWeight: '600',
        color: isDark ? '#e2e8f0' : '#475569',
        background: colors.thBg,
        textAlign: 'left'
    };

    const tdStyle = {
        padding: '0.5rem',
        border: `1px solid ${colors.border}`
    };

    const tableInputStyle = {
        width: '100%',
        border: 'none',
        background: 'transparent',
        padding: '0.4rem',
        outline: 'none',
        fontSize: '0.9rem',
        color: colors.text
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 2000,
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    background: 'rgba(0,0,0,0.8)',
                    backdropFilter: 'blur(5px)',
                    padding: '1rem'
                }}>
                    <motion.div
                        initial={{ opacity: 0, y: 50 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 50 }}
                        style={{
                            background: colors.bg,
                            width: '100%',
                            maxWidth: '1000px',
                            height: '90vh',
                            borderRadius: '16px',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                            color: colors.text
                        }}
                    >
                        {/* Header */}
                        <div style={{
                            padding: '1.5rem',
                            borderBottom: `1px solid ${colors.border}`,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'linear-gradient(to right, #667eea, #764ba2)',
                            color: 'white'
                        }}>
                            <div>
                                <h2 style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>Job Application Form</h2>
                                <p style={{ fontSize: '0.9rem', opacity: 0.9 }}>EASA College of Engineering & Technology</p>
                            </div>
                            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.2)', border: 'none', color: 'white', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                                <FaTimes />
                            </button>
                        </div>

                        {/* Form Content */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '2rem', background: isDark ? '#020617' : '#f8fafc' }}>
                            {submittedResult ? (
                                <div style={{
                                    maxWidth: '620px',
                                    margin: '2rem auto',
                                    background: colors.sectionBg,
                                    border: `1px solid ${colors.border}`,
                                    borderRadius: '16px',
                                    padding: '2.5rem 2rem',
                                    textAlign: 'center',
                                    boxShadow: '0 10px 30px rgba(0,0,0,0.08)'
                                }}>
                                    <div style={{
                                        width: '68px',
                                        height: '68px',
                                        margin: '0 auto 1.25rem',
                                        borderRadius: '50%',
                                        background: 'rgba(16, 185, 129, 0.14)',
                                        color: '#10b981',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '2.1rem'
                                    }}>
                                        <FaCheckCircle />
                                    </div>
                                    <h3 style={{ fontSize: '1.6rem', fontWeight: '800', marginBottom: '0.5rem', color: colors.text }}>
                                        Application Received!
                                    </h3>
                                    <p style={{ color: colors.muted, fontSize: '0.96rem', lineHeight: '1.6', marginBottom: '1.75rem' }}>
                                        Thank you, <strong>{submittedResult.fullName}</strong>. Your application for{' '}
                                        <strong>{submittedResult.position}</strong> has been registered with a unique Tracking ID.
                                    </p>

                                    <div style={{
                                        background: isDark ? '#0f172a' : '#f1f5f9',
                                        border: `1px dashed ${isDark ? '#6366f1' : '#2D2C7A'}`,
                                        borderRadius: '12px',
                                        padding: '1.25rem 1rem',
                                        marginBottom: '1.5rem'
                                    }}>
                                        <div style={{ fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: '700', color: colors.muted, marginBottom: '0.4rem' }}>
                                            Your Unique Tracking ID
                                        </div>
                                        <div style={{
                                            fontFamily: 'monospace',
                                            fontSize: '1.55rem',
                                            fontWeight: '800',
                                            color: isDark ? '#a5b4fc' : '#2D2C7A',
                                            letterSpacing: '1px',
                                            wordBreak: 'break-all'
                                        }}>
                                            {submittedResult.trackingId || 'Generated'}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (submittedResult.trackingId && navigator.clipboard) {
                                                    navigator.clipboard.writeText(submittedResult.trackingId);
                                                    showToast('Tracking ID copied to clipboard!', 'success', 'Copied');
                                                }
                                            }}
                                            style={{
                                                marginTop: '0.85rem',
                                                padding: '0.45rem 1rem',
                                                borderRadius: '8px',
                                                border: `1px solid ${colors.border}`,
                                                background: colors.bg,
                                                color: colors.text,
                                                fontSize: '0.85rem',
                                                fontWeight: '600',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.45rem'
                                            }}
                                        >
                                            <FaCopy /> Copy Tracking ID
                                        </button>
                                    </div>

                                    <p style={{ fontSize: '0.85rem', color: colors.muted, marginBottom: '1.75rem' }}>
                                        Please save this ID carefully (also sent to your email). You can track your review, shortlisting, and interview status anytime on the Careers page.
                                    </p>

                                    <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                                        {onTrackStatus && submittedResult.trackingId && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const id = submittedResult.trackingId;
                                                    setSubmittedResult(null);
                                                    onClose();
                                                    onTrackStatus(id);
                                                }}
                                                style={{
                                                    padding: '0.8rem 1.6rem',
                                                    borderRadius: '10px',
                                                    border: 'none',
                                                    background: 'linear-gradient(to right, #667eea, #764ba2)',
                                                    color: '#fff',
                                                    fontWeight: '700',
                                                    cursor: 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '0.5rem'
                                                }}
                                            >
                                                <FaSearch /> Track Status Now
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSubmittedResult(null);
                                                onClose();
                                            }}
                                            style={{
                                                padding: '0.8rem 1.8rem',
                                                borderRadius: '10px',
                                                border: `1px solid ${colors.border}`,
                                                background: colors.bg,
                                                color: colors.text,
                                                fontWeight: '700',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            Done
                                        </button>
                                    </div>
                                </div>
                            ) : (
                            <form onSubmit={handleSubmit}>

                                {/* SECTION 1: JOB DETAILS */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>1. Job Details</h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.5rem' }}>
                                        <div className="form-group">
                                            <label style={labelStyle}>Designation / Role</label>
                                            <input type="text" name="designation" value={formData.designation} onChange={handleChange} style={inputStyle} placeholder="e.g. Assistant Professor" />
                                        </div>
                                        <div className="form-group">
                                            <label style={labelStyle}>Post Applied For (Category)</label>
                                            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="radio" name="postAppliedFor" value="Teaching" checked={formData.postAppliedFor === 'Teaching'} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> Teaching</label>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="radio" name="postAppliedFor" value="Non-Teaching" checked={formData.postAppliedFor === 'Non-Teaching'} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> Non-Teaching</label>
                                            </div>
                                        </div>
                                        <div className="form-group">
                                            <label style={labelStyle}>Employment Type</label>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', marginTop: '0.5rem' }}>
                                                {['Regular', 'Contract', 'Visiting', 'Temporary', 'Others'].map(type => (
                                                    <label key={type} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="checkbox" name="employmentType" value={type} checked={formData.employmentType.includes(type)} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> {type}</label>
                                                ))}
                                            </div>
                                            {formData.employmentType.includes('Others') && (
                                                <input
                                                    type="text"
                                                    name="otherEmploymentType"
                                                    value={formData.otherEmploymentType}
                                                    onChange={handleChange}
                                                    placeholder="Please specify employment type..."
                                                    style={{ ...inputStyle, marginTop: '0.8rem' }}
                                                />
                                            )}
                                        </div>
                                        <div className="form-group">
                                            <label style={labelStyle}>Department / Section</label>
                                            <input type="text" name="department" value={formData.department} onChange={handleChange} style={inputStyle} placeholder="e.g. CSE, Mechanical..." />
                                        </div>
                                    </div>
                                </div>

                                {/* SECTION 2: PERSONAL INFO */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>2. Personal Information</h3>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                                        <div style={{ flex: '1 1 320px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '1.5rem' }}>
                                            <div style={{ gridColumn: '1 / -1' }}>
                                                <label style={labelStyle}>Full Name (in BLOCK letters) *</label>
                                                <input type="text" name="fullName" value={formData.fullName} onChange={handleChange} style={{ ...inputStyle, textTransform: 'uppercase' }} required />
                                            </div>
                                            <div>
                                                <label style={labelStyle}>Gender *</label>
                                                <select name="gender" value={formData.gender} onChange={handleChange} style={inputStyle} required>
                                                    <option value="">Select</option>
                                                    <option value="Male">Male</option>
                                                    <option value="Female">Female</option>
                                                    <option value="Other">Other</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label style={labelStyle}>Date of Birth</label>
                                                <input type="date" name="dob" value={formData.dob} onChange={handleChange} style={inputStyle} />
                                            </div>
                                            <div>
                                                <label style={labelStyle}>Age</label>
                                                <input type="number" name="age" value={formData.age} onChange={handleChange} style={inputStyle} />
                                            </div>
                                        </div>

                                        {/* Passport Photo Upload Box (Mandatory) */}
                                        <div
                                            id="applicant-photo-box"
                                            style={{
                                                width: '165px',
                                                flexShrink: 0,
                                                display: 'flex',
                                                flexDirection: 'column',
                                                alignItems: 'center'
                                            }}
                                        >
                                            <label style={{ ...labelStyle, textAlign: 'center', marginBottom: '0.45rem' }}>
                                                Passport Photo <span style={{ color: '#ef4444' }}>*</span>
                                            </label>
                                            <input
                                                type="file"
                                                accept="image/jpeg,image/jpg,image/png,image/webp"
                                                onChange={handlePhotoChange}
                                                style={{ display: 'none' }}
                                                id="applicant-photo-upload"
                                            />
                                            <label
                                                htmlFor="applicant-photo-upload"
                                                style={{
                                                    width: '148px',
                                                    height: '175px',
                                                    border: `2px dashed ${errors.photo ? '#ef4444' : photoFile ? '#10b981' : colors.border}`,
                                                    borderRadius: '10px',
                                                    background: colors.hover,
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    cursor: 'pointer',
                                                    overflow: 'hidden',
                                                    textAlign: 'center',
                                                    padding: photoPreviewUrl ? 0 : '0.6rem',
                                                    position: 'relative',
                                                    transition: 'border-color 0.2s'
                                                }}
                                                title="Click to upload passport-size photograph (Mandatory)"
                                            >
                                                {photoPreviewUrl ? (
                                                    <>
                                                        <img
                                                            src={photoPreviewUrl}
                                                            alt="Applicant Passport Preview"
                                                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                        />
                                                        <span style={{
                                                            position: 'absolute',
                                                            bottom: 0,
                                                            left: 0,
                                                            right: 0,
                                                            background: 'rgba(15, 23, 42, 0.78)',
                                                            color: '#fff',
                                                            fontSize: '0.72rem',
                                                            fontWeight: '600',
                                                            padding: '0.25rem'
                                                        }}>
                                                            Change Photo
                                                        </span>
                                                    </>
                                                ) : (
                                                    <div style={{ color: colors.muted, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                                                        <FaCamera size={24} style={{ color: errors.photo ? '#ef4444' : '#667eea' }} />
                                                        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: colors.text }}>Upload Photo *</span>
                                                        <span style={{ fontSize: '0.68rem', lineHeight: 1.3 }}>Passport size<br />JPG / PNG (Max 5MB)</span>
                                                    </div>
                                                )}
                                            </label>
                                            {photoFile && (
                                                <button
                                                    type="button"
                                                    onClick={clearPhotoSelection}
                                                    style={{
                                                        marginTop: '0.4rem',
                                                        background: 'none',
                                                        border: 'none',
                                                        color: '#ef4444',
                                                        fontSize: '0.75rem',
                                                        fontWeight: '600',
                                                        cursor: 'pointer',
                                                        textDecoration: 'underline'
                                                    }}
                                                >
                                                    Remove Photo
                                                </button>
                                            )}
                                            {errors.photo && (
                                                <span style={{ color: '#ef4444', fontSize: '0.75rem', fontWeight: '600', marginTop: '0.3rem', textAlign: 'center' }}>
                                                    {errors.photo}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem' }}>
                                        <div>
                                            <label style={labelStyle}>Marital Status</label>
                                            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="radio" name="maritalStatus" value="Single" checked={formData.maritalStatus === 'Single'} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> Single</label>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="radio" name="maritalStatus" value="Married" checked={formData.maritalStatus === 'Married'} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> Married</label>
                                            </div>
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Nationality</label>
                                            <input type="text" name="nationality" value={formData.nationality} onChange={handleChange} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Community</label>
                                            <input type="text" name="community" value={formData.community} onChange={handleChange} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Caste (Optional)</label>
                                            <input type="text" name="caste" value={formData.caste} onChange={handleChange} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Aadhaar No</label>
                                            <input type="text" name="aadhaarNo" value={formData.aadhaarNo} onChange={handleChange} style={inputStyle} required />
                                        </div>
                                        <div>
                                            <label style={labelStyle}>PAN No (Optional)</label>
                                            <input type="text" name="panNo" value={formData.panNo} onChange={handleChange} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Mobile No *</label>
                                            <input
                                                type="tel"
                                                name="mobileNo"
                                                value={formData.mobileNo}
                                                onChange={handleChange}
                                                maxLength={10}
                                                pattern="[0-9]{10}"
                                                title="Please enter a 10-digit mobile number"
                                                placeholder="10-digit Mobile No"
                                                style={{
                                                    ...inputStyle,
                                                    border: errors.mobileNo ? '1px solid #ef4444' : inputStyle.border
                                                }}
                                                required
                                            />
                                            {errors.mobileNo && <span style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '0.25rem', display: 'block' }}>{errors.mobileNo}</span>}
                                        </div>
                                        <div>
                                            <label style={labelStyle}>Email ID *</label>
                                            <input
                                                type="email"
                                                name="email"
                                                value={formData.email}
                                                onChange={handleChange}
                                                style={{
                                                    ...inputStyle,
                                                    border: errors.email ? '1px solid #ef4444' : inputStyle.border
                                                }}
                                                required
                                            />
                                            {errors.email && <span style={{ color: '#ef4444', fontSize: '0.8rem', marginTop: '0.25rem', display: 'block' }}>{errors.email}</span>}
                                        </div>
                                        <div style={{ gridColumn: '1 / -1' }}>
                                            <label style={labelStyle}>Present Address *</label>
                                            <textarea name="presentAddress" value={formData.presentAddress} onChange={handleChange} style={textareaStyle} rows="3" required />
                                        </div>
                                        <div style={{ gridColumn: '1 / -1' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                                                <label style={labelStyle}>Permanent Address</label>
                                                <label style={{ fontSize: '0.9rem', color: colors.text, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                    <input type="checkbox" name="sameAsPresent" checked={formData.sameAsPresent} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> Same as Present
                                                </label>
                                            </div>
                                            <textarea name="permanentAddress" value={formData.permanentAddress} onChange={handleChange} style={textareaStyle} rows="3" disabled={formData.sameAsPresent} />
                                        </div>
                                    </div>
                                </div>

                                {/* SECTION 3: QUALIFICATIONS */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>3. Educational Qualifications</h3>
                                    <p style={{ marginBottom: '1rem', color: colors.muted, fontSize: '0.9rem' }}>Note: SSLC, HSC/Diploma, and UG Degree details are mandatory.</p>
                                    <div style={{ overflowX: 'auto' }}>
                                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '800px' }}>
                                            <thead>
                                                <tr>
                                                    <th style={thStyle}>Qualification</th>
                                                    <th style={thStyle}>Specialization</th>
                                                    <th style={thStyle}>Institution / University</th>
                                                    <th style={thStyle}>Year</th>
                                                    <th style={thStyle}>% / CGPA</th>
                                                    <th style={thStyle}>Class</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {formData.education.map((edu, idx) => (
                                                    <tr key={idx} style={{ borderBottom: `1px solid ${colors.border}` }}>
                                                        <td style={tdStyle}><strong style={{ color: colors.text }}>{edu.level} {idx < 3 && <span style={{ color: 'red' }}>*</span>}</strong></td>
                                                        <td style={tdStyle}><input type="text" value={edu.specialization} onChange={(e) => handleEducationChange(idx, 'specialization', e.target.value)} style={tableInputStyle} /></td>
                                                        <td style={tdStyle}><input type="text" value={edu.institution} onChange={(e) => handleEducationChange(idx, 'institution', e.target.value)} style={tableInputStyle} placeholder={idx < 3 ? "Required" : ""} /></td>
                                                        <td style={tdStyle}><input type="text" value={edu.year} onChange={(e) => handleEducationChange(idx, 'year', e.target.value)} style={tableInputStyle} placeholder={idx < 3 ? "Required" : ""} /></td>
                                                        <td style={tdStyle}><input type="text" value={edu.percentage} onChange={(e) => handleEducationChange(idx, 'percentage', e.target.value)} style={tableInputStyle} /></td>
                                                        <td style={tdStyle}><input type="text" value={edu.class} onChange={(e) => handleEducationChange(idx, 'class', e.target.value)} style={tableInputStyle} /></td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div style={{ marginTop: '1.5rem' }}>
                                        <label style={labelStyle}>Additional Qualifications</label>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', marginTop: '0.5rem', padding: '1rem', background: colors.checkboxBg, borderRadius: '8px' }}>
                                            {['NET', 'SET', 'GATE', 'SLET', 'PhD Guideship', 'AICTE-QIP', 'Others'].map(q => (
                                                <label key={q} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}>
                                                    <input type="checkbox" name="additionalQualifications" value={q} checked={formData.additionalQualifications.includes(q)} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} />
                                                    {q}
                                                </label>
                                            ))}
                                        </div>
                                        {formData.additionalQualifications.includes('Others') && (
                                            <input
                                                type="text"
                                                name="otherAdditionalQualification"
                                                value={formData.otherAdditionalQualification}
                                                onChange={handleChange}
                                                placeholder="Please specify other qualifications..."
                                                style={{ ...inputStyle, marginTop: '0.8rem' }}
                                            />
                                        )}
                                    </div>
                                </div>

                                {/* SECTION 4: EXPERIENCE */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                        <h3 style={{ ...sectionUploadHeaderStyle, marginBottom: 0, borderBottom: 'none' }}>4. Experience Details</h3>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', background: colors.checkboxBg, padding: '0.5rem 1rem', borderRadius: '8px', color: colors.text }}>
                                            <input
                                                type="checkbox"
                                                name="isFresher"
                                                checked={formData.isFresher}
                                                onChange={handleChange}
                                                style={{ cursor: 'pointer', accentColor: '#667eea' }}
                                            />
                                            <span style={{ fontWeight: 600 }}>I am a Fresher</span>
                                        </label>
                                    </div>

                                    {!formData.isFresher ? (
                                        <>
                                            <div style={{ marginBottom: '1.5rem' }}>
                                                <label style={labelStyle}>Total Experience (Years)*</label>
                                                <input
                                                    type="number"
                                                    name="totalExperienceYears"
                                                    value={formData.totalExperienceYears}
                                                    onChange={handleChange}
                                                    style={{ ...inputStyle, maxWidth: '200px' }}
                                                    placeholder="Minimum 1 year"
                                                    min="1"
                                                    required
                                                />
                                            </div>

                                            <h4 style={{ ...labelStyle, fontSize: '1.1rem', marginTop: '1rem', marginBottom: '0.5rem' }}>Teaching Experience</h4>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1rem' }}>
                                                <thead>
                                                    <tr>
                                                        <th style={thStyle}>Institution</th>
                                                        <th style={thStyle}>Designation</th>
                                                        <th style={thStyle}>From</th>
                                                        <th style={thStyle}>To</th>
                                                        <th style={thStyle}>Experience (Y/M)</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {formData.teachingExperience.map((exp, idx) => (
                                                        <tr key={idx} style={{ borderBottom: `1px solid ${colors.border}` }}>
                                                            <td style={tdStyle}><input type="text" value={exp.institution} onChange={(e) => handleTeachingExpChange(idx, 'institution', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.designation} onChange={(e) => handleTeachingExpChange(idx, 'designation', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="date" value={exp.from} onChange={(e) => handleTeachingExpChange(idx, 'from', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="date" value={exp.to} onChange={(e) => handleTeachingExpChange(idx, 'to', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.experience} onChange={(e) => handleTeachingExpChange(idx, 'experience', e.target.value)} style={tableInputStyle} /></td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                                <tfoot>
                                                    <tr>
                                                        <td colSpan="5" style={{ padding: '0.5rem', textAlign: 'center' }}>
                                                            <button type="button" onClick={addTeachingExp} style={{ background: 'none', border: 'none', color: '#667eea', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', width: '100%' }}>
                                                                <FaPlus size={12} /> Add Teaching Experience
                                                            </button>
                                                        </td>
                                                    </tr>
                                                </tfoot>
                                            </table>

                                            <h4 style={{ ...labelStyle, fontSize: '1.1rem', marginTop: '1.5rem', marginBottom: '0.5rem' }}>Industry / Administrative Experience</h4>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                <thead>
                                                    <tr>
                                                        <th style={thStyle}>Organization</th>
                                                        <th style={thStyle}>Designation</th>
                                                        <th style={thStyle}>Nature of Work</th>
                                                        <th style={thStyle}>Period</th>
                                                        <th style={thStyle}>Experience</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {formData.industryExperience.map((exp, idx) => (
                                                        <tr key={idx} style={{ borderBottom: `1px solid ${colors.border}` }}>
                                                            <td style={tdStyle}><input type="text" value={exp.organization} onChange={(e) => handleIndustryExpChange(idx, 'organization', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.designation} onChange={(e) => handleIndustryExpChange(idx, 'designation', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.nature} onChange={(e) => handleIndustryExpChange(idx, 'nature', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.period} onChange={(e) => handleIndustryExpChange(idx, 'period', e.target.value)} style={tableInputStyle} /></td>
                                                            <td style={tdStyle}><input type="text" value={exp.experience} onChange={(e) => handleIndustryExpChange(idx, 'experience', e.target.value)} style={tableInputStyle} /></td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                                <tfoot>
                                                    <tr>
                                                        <td colSpan="5" style={{ padding: '0.5rem', textAlign: 'center' }}>
                                                            <button type="button" onClick={addIndustryExp} style={{ background: 'none', border: 'none', color: '#667eea', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', width: '100%' }}>
                                                                <FaPlus size={12} /> Add Industry Experience
                                                            </button>
                                                        </td>
                                                    </tr>
                                                </tfoot>
                                            </table>
                                        </>
                                    ) : (
                                        <div style={{ textAlign: 'center', padding: '2rem', color: colors.muted, fontStyle: 'italic' }}>
                                            As a fresher, experience details are not required.
                                        </div>
                                    )}
                                </div>

                                {/* SECTION 5: SALARY & SKILLS */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>5. Salary & Skills</h3>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
                                        <div><label style={labelStyle}>Last Drawn Salary (Gross) *</label><input type="text" name="lastDrawnSalary" value={formData.lastDrawnSalary} onChange={handleChange} style={inputStyle} required /></div>
                                        <div><label style={labelStyle}>Expected Salary *</label><input type="text" name="expectedSalary" value={formData.expectedSalary} onChange={handleChange} style={inputStyle} required /></div>
                                        <div><label style={labelStyle}>Preferred Joining Date</label><input type="date" name="preferredJoiningDate" value={formData.preferredJoiningDate} onChange={handleChange} style={inputStyle} /></div>
                                    </div>

                                    <h4 style={labelStyle}>Software / Tools Known</h4>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', marginTop: '0.5rem', marginBottom: '1.5rem' }}>
                                        {['MS Office', 'ERP', 'LMS', 'AI Tools', 'Others'].map(tool => (
                                            <label key={tool} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: colors.text, cursor: 'pointer' }}><input type="checkbox" name="softwareSkills" value={tool} checked={formData.softwareSkills.includes(tool)} onChange={handleChange} style={{ cursor: 'pointer', accentColor: '#667eea' }} /> {tool}</label>
                                        ))}
                                    </div>
                                    {formData.softwareSkills.includes('Others') && (
                                        <div style={{ marginBottom: '1.5rem' }}>
                                            <input
                                                type="text"
                                                name="otherSoftwareSkill"
                                                value={formData.otherSoftwareSkill}
                                                onChange={handleChange}
                                                placeholder="Please specify other software/tools..."
                                                style={inputStyle}
                                            />
                                        </div>
                                    )}

                                    <h4 style={labelStyle}>Academic / Professional Contributions</h4>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '0.5rem' }}>
                                        <input type="text" name="publications" placeholder="Publications (Journals/Conferences)" value={formData.publications} onChange={handleChange} style={inputStyle} />
                                        <input type="text" name="books" placeholder="Books / Chapters / Patents" value={formData.books} onChange={handleChange} style={inputStyle} />
                                        <input type="text" name="fdps" placeholder="FDPs / Workshops Attended" value={formData.fdps} onChange={handleChange} style={inputStyle} />
                                        <input type="text" name="nptel" placeholder="NPTEL / Other Courses" value={formData.nptel} onChange={handleChange} style={inputStyle} />
                                    </div>
                                </div>

                                {/* SECTION 6: RESUME UPLOAD */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>6. Upload Resume/CV</h3>
                                    <div style={{ padding: '1rem', border: `2px dashed ${colors.border}`, borderRadius: '8px', textAlign: 'center', cursor: 'pointer', background: colors.hover }}>
                                        <input
                                            type="file"
                                            accept="application/pdf"
                                            onChange={handleFileChange}
                                            style={{ display: 'none' }}
                                            id="resume-upload"
                                        />
                                        <label htmlFor="resume-upload" style={{ cursor: 'pointer', display: 'block', width: '100%' }}>
                                            {resumeFile ? (
                                                <div style={{ color: 'green', fontWeight: 'bold' }}>
                                                    {resumeFile.name} ({(resumeFile.size / 1024).toFixed(2)} KB)
                                                </div>
                                            ) : (
                                                <div style={{ color: colors.muted }}>
                                                    <p style={{ marginBottom: '0.5rem', fontSize: '1.2rem' }}>Click to upload Resume</p>
                                                    <p style={{ fontSize: '0.9rem' }}>Only PDF files are allowed</p>
                                                </div>
                                            )}
                                        </label>
                                    </div>
                                    {resumeFile && (
                                        <button
                                            type="button"
                                            onClick={() => setResumeFile(null)}
                                            style={{ marginTop: '1rem', color: 'red', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                                        >
                                            Remove File
                                        </button>
                                    )}
                                </div>

                                {/* SECTION 7: REFERENCES */}
                                <div className="form-section" style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', border: `1px solid ${colors.border}` }}>
                                    <h3 style={sectionUploadHeaderStyle}>7. References (Two Mandatory)</h3>
                                    {formData.references.map((ref, idx) => (
                                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem', marginBottom: '1rem', paddingBottom: '1rem', borderBottom: idx < formData.references.length - 1 ? `1px dashed ${colors.border}` : 'none' }}>
                                            <input type="text" placeholder="Name" value={ref.name} onChange={(e) => handleReferenceChange(idx, 'name', e.target.value)} style={inputStyle} required />
                                            <input type="text" placeholder="Designation" value={ref.designation} onChange={(e) => handleReferenceChange(idx, 'designation', e.target.value)} style={inputStyle} required />
                                            <input type="text" placeholder="Organization" value={ref.organization} onChange={(e) => handleReferenceChange(idx, 'organization', e.target.value)} style={inputStyle} required />
                                            <input type="text" placeholder="Contact No" value={ref.contact} onChange={(e) => handleReferenceChange(idx, 'contact', e.target.value)} style={inputStyle} required />
                                        </div>
                                    ))}
                                </div>

                                {/* DECLARATION & SUBMIT */}
                                <div style={{ marginBottom: '2rem', background: colors.sectionBg, padding: '1.5rem', borderRadius: '12px', border: `1px solid ${colors.border}` }}>
                                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer', color: colors.text }}>
                                        <input
                                            type="checkbox"
                                            name="declaration"
                                            checked={formData.declaration}
                                            onChange={handleChange}
                                            style={{ marginTop: '0.2rem', cursor: 'pointer', accentColor: '#667eea' }}
                                        />
                                        <span style={{ fontSize: '0.95rem', color: colors.text, lineHeight: '1.5' }}>
                                            I hereby declare that the information provided above is true to the best of my knowledge and belief. I understand that any misrepresentation of facts will lead to immediate cancellation of my application/appointment.
                                        </span>
                                    </label>
                                </div>

                                <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end', marginTop: '2rem' }}>
                                    <button type="button" onClick={onClose} style={{ padding: '0.8rem 2rem', borderRadius: '8px', border: `1px solid ${colors.border}`, background: colors.sectionBg, cursor: 'pointer', fontWeight: 'bold', color: colors.text }}>Cancel</button>
                                    <button
                                        type="submit"
                                        disabled={loading || !formData.declaration}
                                        style={{
                                            padding: '0.8rem 3rem',
                                            borderRadius: '8px',
                                            border: 'none',
                                            background: 'linear-gradient(to right, #667eea, #764ba2)',
                                            color: 'white',
                                            fontWeight: 'bold',
                                            cursor: formData.declaration ? 'pointer' : 'not-allowed',
                                            opacity: (loading || !formData.declaration) ? 0.6 : 1
                                        }}
                                    >
                                        {loading ? 'Submitting...' : 'Submit Application'}
                                    </button>
                                </div>

                            </form>
                            )}
                        </div>
                    </motion.div>
                </div>
            )}
            <style>{`
                /* Dropdown visibility fix */
                select option {
                    background-color: ${isDark ? '#1e293b' : '#ffffff'};
                    color: ${isDark ? '#ffffff' : '#000000'};
                }
            `}</style>
        </AnimatePresence>
    );
};

export default JobApplicationForm;
