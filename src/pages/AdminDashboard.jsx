import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import API_BASE_URL, { clearApiCache } from '../api';
import { departments as staticDepartments, resolveCanonicalDepartmentSlug } from '../data/departmentsData';
import {
    DEFAULT_CLUBS,
    DEFAULT_CELLS,
    mergeClubCellsWithDb,
    resolveClubCellLogos
} from '../data/clubsCellsData';
import ClubCellEventsTable from '../components/ClubCellEventsTable';
import ImageUpload from '../components/ImageUpload';
import DepartmentManager from '../components/DepartmentManager';
import CertificateCollectionAdmin from '../components/CertificateCollectionAdmin';
import {
    USER_ROLE_OPTIONS,
    getCurrentAdminIdentity,
    filterUsersList,
    getBulkTargetUsers,
    updateUserAccount,
    assignBulkDefaultPassword
} from '../utils/userAdmin';

const parseGalleryPhotos = (photosValue, fallbackImage = '') => {
    let list = [];
    if (Array.isArray(photosValue)) {
        list = photosValue;
    } else if (typeof photosValue === 'string' && photosValue.trim()) {
        try {
            const parsed = JSON.parse(photosValue);
            list = Array.isArray(parsed) ? parsed : [];
        } catch {
            list = [];
        }
    }

    const normalized = list
        .map(p => {
            if (typeof p === 'string') return { src: p.trim(), caption: '' };
            if (!p || typeof p !== 'object') return null;
            return {
                src: String(p.src || p.url || p.image || '').trim(),
                caption: String(p.caption || p.title || '').trim()
            };
        })
        .filter(p => p && p.src);

    if (fallbackImage && !normalized.some(p => p.src === fallbackImage)) {
        normalized.unshift({ src: fallbackImage, caption: '' });
    }
    return normalized;
};

const mergeUploadedUrlsToGallery = (existingPhotosValue, urls, defaultCaption = '') => {
    const existing = parseGalleryPhotos(existingPhotosValue);
    const seen = new Set(existing.map(p => p.src));
    const additions = (Array.isArray(urls) ? urls : [urls])
        .map(u => String(u || '').trim())
        .filter(u => u && !seen.has(u))
        .map(u => {
            seen.add(u);
            return { src: u, caption: defaultCaption };
        });
    return [...existing, ...additions];
};

const getDepartmentDisplayName = (slugOrId, allDepts = staticDepartments) => {
    if (!slugOrId) return 'General Campus';
    const canonical = resolveCanonicalDepartmentSlug(slugOrId);
    const match = (allDepts || []).find(d =>
        resolveCanonicalDepartmentSlug(d.slug || d.id) === canonical ||
        String(d.slug || '').toLowerCase() === String(slugOrId).toLowerCase()
    );
    return match ? match.name : slugOrId;
};

const normalizeMouList = (value) => {
    if (!Array.isArray(value)) return [];
    return value
        .filter(m => m && typeof m === 'object')
        .map(m => ({
            ...(m._id ? { _id: m._id } : {}),
            partner: String(m.partner || m.organization || m.company || '').trim(),
            purpose: String(m.purpose || m.description || '').trim(),
            year: String(m.year || m.date || '').trim(),
            benefits: String(m.benefits || m.focus || '').trim(),
            logo: String(m.logo || m.image || '').trim(),
            documentUrl: String(m.documentUrl || m.pdf_url || m.fileUrl || '').trim()
        }))
        .filter(m => m.partner || m.purpose);
};


// Helper Component for Dynamic JSON Lists
const DynamicJsonBuilder = ({ value, onChange, fields, label }) => {
    // Parse value on render to ensure sync, memoize to avoid unnecessary ops
    const items = React.useMemo(() => {
        try {
            const parsed = JSON.parse(value || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }, [value]);

    const updateItem = (index, key, val) => {
        const newItems = [...items];
        newItems[index] = { ...newItems[index], [key]: val };
        onChange(JSON.stringify(newItems));
    };

    const addItem = () => {
        const newItem = fields.reduce((acc, field) => ({ ...acc, [field.key]: '' }), {});
        const newItems = [...items, newItem];
        onChange(JSON.stringify(newItems));
    };

    const removeItem = (index) => {
        const newItems = items.filter((_, i) => i !== index);
        onChange(JSON.stringify(newItems));
    };

    return (
        <div style={{ marginBottom: '1rem' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'block' }}>{label}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {items.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start', background: 'rgba(255,255,255,0.02)', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--glass-border)' }}>
                        <div style={{ flex: 1, display: 'grid', gap: '0.5rem', gridTemplateColumns: `repeat(${fields.length}, 1fr)` }}>
                            {fields.map(field => (
                                <div key={field.key} style={{ display: 'flex', flexDirection: 'column' }}>
                                    {field.type === 'image' ? (
                                        <ImageUpload
                                            value={item[field.key] || ''}
                                            onUpload={(url) => updateItem(idx, field.key, url)}
                                        />
                                    ) : field.type === 'file' ? (
                                        <ImageUpload
                                            accept=".pdf"
                                            placeholder="Upload PDF"
                                            value={item[field.key] || ''}
                                            onUpload={(url) => updateItem(idx, field.key, url)}
                                        />
                                    ) : field.type === 'textarea' ? (
                                        <textarea
                                            placeholder={field.label}
                                            value={item[field.key] || ''}
                                            onChange={(e) => updateItem(idx, field.key, e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', fontSize: '0.85rem', minHeight: '60px', resize: 'vertical' }}
                                        />
                                    ) : field.type === 'image-list' ? (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                                {(item[field.key] || []).map((img, imgIdx) => (
                                                    <div key={imgIdx} style={{ position: 'relative', width: '80px', height: '80px' }}>
                                                        <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--glass-border)' }} />
                                                        <button type="button" onClick={() => {
                                                            const newArr = (item[field.key] || []).filter((_, i) => i !== imgIdx);
                                                            updateItem(idx, field.key, newArr);
                                                        }} style={{ position: 'absolute', top: -5, right: -5, background: 'red', color: 'white', border: 'none', borderRadius: '50%', width: '18px', height: '18px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                                                    </div>
                                                ))}
                                            </div>
                                            <div style={{ width: '100%' }}>
                                                <ImageUpload
                                                    value=""
                                                    onUpload={(url) => {
                                                        const current = item[field.key] || [];
                                                        // Ensure it is array
                                                        const newArr = Array.isArray(current) ? [...current, url] : [url];
                                                        updateItem(idx, field.key, newArr);
                                                    }}
                                                    placeholder={`+ Add Image`}
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <input
                                            type={field.type || 'text'}
                                            placeholder={field.label}
                                            value={item[field.key] || ''}
                                            onChange={(e) => updateItem(idx, field.key, e.target.value)}
                                            style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                                        />
                                    )}
                                </div>
                            ))}
                        </div>
                        <button type="button" onClick={() => removeItem(idx)} style={{ color: '#ff4444', background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.5rem' }}>×</button>
                    </div>
                ))}
            </div>
            <button type="button" onClick={addItem} style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--primary)', background: 'transparent', border: '1px dashed var(--primary)', padding: '0.4rem 0.8rem', borderRadius: '4px', cursor: 'pointer', width: '100%' }}>+ Add Item</button>
        </div>
    );
};

// Helper Component for HTML Content as List
const HtmlContentBuilder = ({ value, onChange, label }) => {
    // Parse individual paragraphs, removing tags for edit mode
    const paragraphs = React.useMemo(() => {
        if (!value) return [''];
        // Split by </p> to get potential paragraphs
        const parts = value.split('</p>');
        // Clean each part: remove opening <p> and other tags if needed, or just keep inner text
        // Ideally we just want the text inside <p>...</p>
        return parts
            .map(p => p.replace(/<p>/g, '').trim()) // remove <p> tags
            .filter(p => p.length > 0 || value.includes('<p></p>')); // keep empty if it was explicit
    }, [value]);

    const updateParagraph = (index, newVal) => {
        const newParas = [...paragraphs];
        newParas[index] = newVal;
        // Reconstruct HTML: wrap each in <p>
        const html = newParas.map(p => `<p>${p}</p>`).join('');
        onChange(html);
    };

    const addParagraph = () => {
        const newParas = [...paragraphs, ''];
        const html = newParas.map(p => `<p>${p}</p>`).join('');
        onChange(html);
    };

    const removeParagraph = (index) => {
        const newParas = paragraphs.filter((_, i) => i !== index);
        const html = newParas.map(p => `<p>${p}</p>`).join('');
        onChange(html);
    };

    return (
        <div style={{ marginBottom: '1rem' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'block' }}>{label}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {paragraphs.length === 0 && (
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>No content yet. Add a paragraph.</div>
                )}
                {paragraphs.map((para, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                        <textarea
                            value={para}
                            onChange={(e) => updateParagraph(idx, e.target.value)}
                            style={{ flex: 1, padding: '0.5rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', fontSize: '0.9rem', minHeight: '60px' }}
                            placeholder="Type paragraph content here..."
                        />
                        <button type="button" onClick={() => removeParagraph(idx)} style={{ color: '#ff4444', background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.5rem' }}>×</button>
                    </div>
                ))}
            </div>
            <button type="button" onClick={addParagraph} style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--primary)', background: 'transparent', border: '1px dashed var(--primary)', padding: '0.4rem 0.8rem', borderRadius: '4px', cursor: 'pointer', width: '100%' }}>+ Add Paragraph</button>
        </div>
    );
};

const AdminDashboard = () => {
    const navigate = useNavigate();

    useEffect(() => {
        const token = localStorage.getItem('admin_token');
        if (!token) {
            navigate('/login');
        }
    }, [navigate]);

    // Function to check if token is expired (403 Forbidden)
    const handleTokenExpiry = (status) => {
        if (status === 403) {
            alert('Your session has expired. Please login again.');
            localStorage.removeItem('admin_token');
            navigate('/login');
            return true;
        }
        return false;
    };

    const [activeTab, setActiveTab] = useState(() => {
        const tabParam = new URLSearchParams(window.location.search).get('tab');
        return tabParam || 'admissions';
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [showModal, setShowModal] = useState(false);

    // Data States
    const [admissions, setAdmissions] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [heroSlides, setHeroSlides] = useState([]);
    const [programs, setPrograms] = useState([]);
    const [newsEvents, setNewsEvents] = useState([]);
    const [placements, setPlacements] = useState([]);
    const [gallery, setGallery] = useState([]);
    const [facultyStats, setFacultyStats] = useState([]);
    const [missionVision, setMissionVision] = useState({ vision: '', mission: [] });
    const [coreBeliefs, setCoreBeliefs] = useState([]);
    const [ugCourses, setUgCourses] = useState([]);
    const [pgCourses, setPgCourses] = useState([]);
    const [researchCourses, setResearchCourses] = useState([]);
    const [managementMembers, setManagementMembers] = useState([]);
    const [departments, setDepartments] = useState([]);

    // Department Management States
    const [selectedDepartment, setSelectedDepartment] = useState(null);
    const [deptTab, setDeptTab] = useState('faculty'); // faculty, gallery, events
    const [deptFaculty, setDeptFaculty] = useState([]);
    const [deptGallery, setDeptGallery] = useState({ events: [], images: [], departmentGallery: [] });
    const [galleryDeptFilter, setGalleryDeptFilter] = useState('all');
    const [deptEvents, setDeptEvents] = useState([]);
    const [deptLabs, setDeptLabs] = useState([]);
    const [deptLabForm, setDeptLabForm] = useState({ name: '', image: '', description: '', equipment: '', order: 0, department: '' });
    const [deptMous, setDeptMous] = useState([]);
    const [deptMouForm, setDeptMouForm] = useState({ partner: '', purpose: '', year: '', benefits: '', logo: '', documentUrl: '' });
    const [resources, setResources] = useState([]); // Resource List
    const [years, setYears] = useState([]); // Years

    const [institution, setInstitution] = useState(null);
    const [infrastructure, setInfrastructure] = useState(null);
    const [sustainability, setSustainability] = useState(null);
    const [communityOutreach, setCommunityOutreach] = useState(null);
    const [researchItems, setResearchItems] = useState([]); // Research Items
    const [careers, setCareers] = useState([]); // Careers

    const [lifeOfEASA, setLifeOfEASA] = useState([]); // Life of EASA
    const [instituteMilestones, setInstituteMilestones] = useState([]); // Milestones
    const [pages, setPages] = useState([]); // Dynamic Pages
    const [alumni, setAlumni] = useState([]); // Alumni
    const [enquiries, setEnquiries] = useState([]); // Enquiries
    const [tickerAlerts, setTickerAlerts] = useState([]); // Ticker Alerts
    const [popupAlert, setPopupAlert] = useState(null); // Popup Alert
    const [libraryData, setLibraryData] = useState(null); // Library Data
    const [pageHeroes, setPageHeroes] = useState([]); // Page Heroes Manager
    const [scholarships, setScholarships] = useState([]); // Scholarships
    const [placementData, setPlacementData] = useState(null); // Placement Page Data
    const [videos, setVideos] = useState([]); // Video Gallery
    const [grievances, setGrievances] = useState([]); // Grievances
    const [virtualTour, setVirtualTour] = useState(null); // Virtual Tour
    const [moments, setMoments] = useState([]);
    const [advice, setAdvice] = useState([]);
    const [momentForm, setMomentForm] = useState({ title: '', description: '', image: '', date: '' });
    const [adviceForm, setAdviceForm] = useState({ name: '', role: '', message: '', image: '' });
    const [sports, setSports] = useState([]);
    const [sportForm, setSportForm] = useState({ name: '', type: 'Outdoor', count: '', image: '', description: '', gallery: '[]' });
    const [festPageData, setFestPageData] = useState(null);
    const [users, setUsers] = useState([]); // User Management State
    const [jobApplications, setJobApplications] = useState([]); // Job Applications
    const [counselingList, setCounselingList] = useState([]); // Career / Higher Ed Counseling
    const [startupPitches, setStartupPitches] = useState([]); // Startup EDC Pitches
    const [pacFeedbacks, setPacFeedbacks] = useState([]); // PAC Feedback
    const [partnerConnects, setPartnerConnects] = useState([]); // SDG Partner Connect
    const [newsletterSubscribers, setNewsletterSubscribers] = useState([]); // Newsletter Subscribers
    const [sdgs, setSdgs] = useState([]); // SDG Goals & Images
    const [sdgFilter, setSdgFilter] = useState('all');
    const [sdgForm, setSdgForm] = useState({
        goalNumber: 'SDG 01',
        title: '',
        subTitle: '',
        color: '#10B981',
        bgLight: 'rgba(16, 185, 129, 0.08)',
        icon: '',
        image: '',
        policies: 0,
        mediaCoverage: 0,
        events: 0,
        description: '',
        initiatives: '',
        metricValue: '',
        metricLabel: '',
        category: 'goal',
        order: 1
    });


    // Department Form State
    const [deptForm, setDeptForm] = useState({
        slug: '', type: 'UG', order: 0, name: '', heroImage: '', overview: '', brochure: '',
        studentCount: '', facultyCount: '', labCount: '',
        vision: '', mission: '', peo: '', pso: '', po: '',
        quickFacts: '[]', milestones: '[]', coreValues: '[]',
        gallery: [],
        mou: [],
        mouCustomized: false,
        hod: { name: '', designation: '', image: '', message: '' }
    });

    const [facultyForm, setFacultyForm] = useState({
        name: '', designation: '', department: '', image: '',
        qualification: '', experience: '', email: '', researchArea: '', order: 0
    });

    // Generic Edit State
    const [editingItem, setEditingItem] = useState(null);

    // Forms State
    const [sessionForm, setSessionForm] = useState({ title: '', startDate: '', endDate: '', status: 'Upcoming', description: '' });
    const [heroForm, setHeroForm] = useState({ image: '', mobileImage: '', title: '', subtitle: '', titleColor: '#ffffff', subtitleColor: '#ffffff', buttonBgColor: '#1B2A6B', buttonTextColor: '#ffffff' });
    const [programForm, setProgramForm] = useState({ title: '', subtitle: '', description: '', image: '', color: '' });
    const [newsForm, setNewsForm] = useState({ image: '', title: '', date: '', time: '', venue: '', category: 'News', desc: '', content: '', pdf_url: '' });
    const [placementForm, setPlacementForm] = useState({ name: '', logo: '', row: 1 });
    const [galleryEventForm, setGalleryEventForm] = useState({ eventName: '', date: '', image: '', photos: '[]', shortDescription: '', department: '' });
    const [facultyStatForm, setFacultyStatForm] = useState({ value: '', label: '' });
    const [beliefForm, setBeliefForm] = useState({ icon: 'FaStar', title: '', description: '' });

    const [ugCourseForm, setUgCourseForm] = useState({ title: '', description: '', duration: '', eligibility: '', image: '', fees: '', category: 'UG' });
    const [mgmtForm, setMgmtForm] = useState({ name: '', designation: '', image_url: '', message: '', social: { facebook: '', instagram: '', x: '' }, category: 'management' });
    const [milestoneForm, setMilestoneForm] = useState({ year: '', title: '', description: '', order: 0 });
    const [missionForm, setMissionForm] = useState({ point: '' }); // For adding single mission point
    const [resourceForm, setResourceForm] = useState({ title: '', category: 'Digital Library', description: '', fileUrl: '' }); // Resource Form
    const [pageForm, setPageForm] = useState({ title: '', slug: '', subtitle: '', heroImage: '', content: '' });
    const [researchForm, setResearchForm] = useState({ title: '', category: 'department-research', type: '', description: '', author: '', department: '', year: new Date().getFullYear().toString(), link: '', image: '' });
    const [careerForm, setCareerForm] = useState({ title: '', department: '', location: '', type: 'Full-time', description: '', requirements: '', responsibilities: '', salary: '', status: 'Active', closingDate: '' });
    const [lifeOfEASAForm, setLifeOfEASAForm] = useState({ imageUrl: '', title: '', category: '', description: '' });
    const [tickerForm, setTickerForm] = useState({ message: '', link: '#', type: 'info', isActive: true });
    const [scholarshipForm, setScholarshipForm] = useState({ name: '', provider: '', amount: '', eligibility: '', deadline: '', link: '', description: '', category: 'Merit' });
    const [videoForm, setVideoForm] = useState({ title: '', url: '', thumbnail: '', category: 'General' });
    const [grievanceForm, setGrievanceForm] = useState({ name: '', email: '', phone: '', type: 'General', subject: '', message: '', rollNo: '', department: '', status: 'Pending' });
    const [userForm, setUserForm] = useState({
        username: '',
        email: '',
        name: '',
        department: '',
        password: '',
        role: 'admin',
        isApproved: true
    }); // User Form
    const [showUserFormPassword, setShowUserFormPassword] = useState(false);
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
    const [passwordModalUser, setPasswordModalUser] = useState(null);
    const [singlePasswordValue, setSinglePasswordValue] = useState('');
    const [showSinglePassword, setShowSinglePassword] = useState(false);
    const [singlePasswordSaving, setSinglePasswordSaving] = useState(false);
    const [clubsCells, setClubsCells] = useState([]);
    const [clubsCellsFilter, setClubsCellsFilter] = useState('All');
    const [selectedClubCell, setSelectedClubCell] = useState(null);
    const [clubCellModalMode, setClubCellModalMode] = useState('item');
    const [editingClubCellEvent, setEditingClubCellEvent] = useState(null);
    const [clubCellForm, setClubCellForm] = useState({
        name: '', slug: '', category: 'Club', badge: '', tagline: '',
        logo: '', logos: [], description: '', activitiesText: '',
        registrationLink: '', coordinator: '', order: 0
    });
    const [clubCellEventForm, setClubCellEventForm] = useState({
        date: '', title: '', description: '', images: []
    });

    useEffect(() => {
        fetchData(activeTab);
    }, [activeTab]);

    const fetchData = async (tab) => {
        setLoading(true);
        setError(null);
        try {
            let endpoint = '';
            let setter = null;

            switch (tab) {
                case 'admissions': endpoint = '/api/admissions'; setter = setAdmissions; break;
                case 'scholarships': endpoint = '/api/scholarships'; setter = setScholarships; break;
                case 'hero': endpoint = '/api/hero-slides'; setter = setHeroSlides; break;
                case 'programs': endpoint = '/api/programs'; setter = setPrograms; break;
                case 'news': endpoint = '/api/news-events'; setter = setNewsEvents; break;
                case 'placement': endpoint = '/api/placement-partners'; setter = setPlacements; break;
                case 'gallery': endpoint = '/api/gallery-events'; setter = setGallery; break;
                case 'about': endpoint = '/api/faculty-stats'; setter = setFacultyStats; break;
                case 'mission': endpoint = '/api/mission-vision'; setter = setMissionVision; break;
                case 'beliefs': endpoint = '/api/core-beliefs'; setter = setCoreBeliefs; break;
                case 'research-courses': endpoint = '/api/research-courses'; setter = setResearchCourses; break;
                case 'departments': endpoint = '/api/departments'; setter = setDepartments; break;
                case 'resources': endpoint = '/api/resources'; setter = setResources; break;
                case 'institution': endpoint = '/api/institution'; setter = setInstitution; break;
                case 'infrastructure': endpoint = '/api/infrastructure'; setter = setInfrastructure; break;
                case 'sustainability': endpoint = '/api/sustainability'; setter = setSustainability; break;
                case 'community-outreach': endpoint = '/api/community-outreach'; setter = setCommunityOutreach; break;
                case 'research-items': endpoint = '/api/research-items'; setter = setResearchItems; break;
                case 'careers': endpoint = '/api/careers'; setter = setCareers; break;

                case 'life-of-EASA': endpoint = '/api/life-at-EASA'; setter = setLifeOfEASA; break;
                case 'milestones': endpoint = '/api/institute-milestones'; setter = setInstituteMilestones; break;
                case 'pages': endpoint = '/api/pages'; setter = setPages; break;
                case 'alumni': endpoint = '/api/alumni'; setter = setAlumni; break;

                case 'enquiries': endpoint = '/api/enquiry'; setter = setEnquiries; break;
                case 'ticker-alerts': endpoint = '/api/ticker-alerts'; setter = setTickerAlerts; break;
                case 'popup-alert': endpoint = '/api/popup-alert'; setter = setPopupAlert; break;
                case 'library': endpoint = '/api/library'; setter = setLibraryData; break;
                case 'pageHeroes': endpoint = '/api/all-heroes'; setter = setPageHeroes; break;
                case 'placement-page': endpoint = '/api/placement-page'; setter = setPlacementData; break;
                case 'video-gallery': endpoint = '/api/video-gallery'; setter = setVideos; break;
                case 'grievances': endpoint = '/api/grievances'; setter = setGrievances; break;
                case 'virtual-tour': endpoint = '/api/virtual-tour'; setter = setVirtualTour; break;
                case 'moments': endpoint = '/api/moments'; setter = setMoments; break;
                case 'advice': endpoint = '/api/advice'; setter = setAdvice; break;
                case 'sports': endpoint = '/api/sports'; setter = setSports; break;
                case 'fest': endpoint = '/api/fest-page'; setter = setFestPageData; break;
                case 'users': endpoint = '/api/users'; setter = setUsers; break; // User Management Case
                case 'job-applications': endpoint = '/api/job-applications'; setter = setJobApplications; break;
                case 'counseling': endpoint = '/api/counseling'; setter = setCounselingList; break;
                case 'startup-pitches': endpoint = '/api/startup-pitches'; setter = setStartupPitches; break;
                case 'pac-feedback': endpoint = '/api/pac-feedback'; setter = setPacFeedbacks; break;
                case 'partner-connect': endpoint = '/api/partner-connect'; setter = setPartnerConnects; break;
                case 'newsletter': endpoint = '/api/newsletter'; setter = setNewsletterSubscribers; break;
                case 'sdgs': endpoint = '/api/sdgs'; setter = setSdgs; break;
                case 'clubs-cells': endpoint = '/api/clubs-cells'; setter = setClubsCells; break;

                // Management Sub-categories (Reusable endpoint)
                case 'leadership':
                case 'administration':
                case 'governance':
                case 'chairperson':
                case 'secretary':
                case 'correspondent':
                case 'principal':
                case 'deans':
                case 'founder':
                case 'management':
                    endpoint = `/api/management-team?category=${tab === 'management' ? '' : tab}`;
                    setter = setManagementMembers;
                    break;

                default: break;
            }

            if (endpoint && setter) {
                const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
                const headers = {};
                if (token) {
                    headers['Authorization'] = `Bearer ${token}`;
                }

                const res = await fetch(`${API_BASE_URL}${endpoint}`, { headers, cache: 'no-store' });

                // Check for token expiry
                if (handleTokenExpiry(res.status)) {
                    return;
                }

                if (!res.ok) throw new Error(`Failed to fetch ${tab}`);
                const data = await res.json();

                // Safety check for list-based data to prevent crashes if API returns object/error
                if ([
                    'admissions', 'scholarships', 'hero', 'about', 'programs', 'news', 'placement',
                    'gallery', 'beliefs', 'research-courses', 'departments', 'resources',
                    'research-items', 'careers', 'life-of-EASA', 'milestones', 'instituteMilestones',
                    'pages', 'alumni', 'enquiries', 'ticker-alerts', 'pageHeroes', 'video-gallery',
                    'grievances', 'moments', 'advice', 'sports', 'users', 'job-applications',
                    'counseling', 'startup-pitches', 'pac-feedback', 'partner-connect', 'newsletter',
                    'sdgs', 'clubs-cells', 'sessions', 'management', 'leadership', 'administration', 'governance',
                    'chairperson', 'secretary', 'correspondent', 'principal', 'deans', 'founder'
                ].includes(tab)) {
                    if (!Array.isArray(data)) {
                        console.error(`Expected array for ${tab} but received:`, data);
                        setter([]);
                        return;
                    }
                }

                if (tab === 'mission') {
                    setter({
                        vision: data?.vision || '',
                        mission: Array.isArray(data?.mission) ? data.mission : []
                    });
                    return;
                }

                setter(data);
            }
        } catch (err) {
            console.error(err);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleGenericDelete = async (id, endpoint, setter) => {
        if (!window.confirm('Are you sure?')) return;
        try {
            // Get the auth token
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');

            const headers = {};

            // Add Authorization header if token exists
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const res = await fetch(`${API_BASE_URL}${endpoint}/${id}`, {
                method: 'DELETE',
                headers
            });

            // Check for token expiry (403 Forbidden)
            if (handleTokenExpiry(res.status)) {
                return;
            }

            if (res.ok) {
                setter(prev => prev.filter(item => item._id !== id));
                alert('Item deleted successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to delete: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error deleting item');
        }
    };

    const handleGenericSubmit = async (e, form, setForm, endpoint, setter, resetForm) => {
        e.preventDefault();
        try {
            const url = editingItem
                ? (`${API_BASE_URL}${endpoint}/${editingItem._id}`)
                : (`${API_BASE_URL}${endpoint}`);
            const method = editingItem ? 'PUT' : 'POST';

            // Get the auth token
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');

            const headers = {
                'Content-Type': 'application/json'
            };

            // Add Authorization header if token exists
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            // Prepare payload - if user edit and password empty, don't send empty password
            let payload = { ...form };
            if (endpoint === '/api/users') {
                if (payload.password && String(payload.password).trim() !== '') {
                    if (String(payload.password).trim().length < 4) {
                        alert('Password must be at least 4 characters long.');
                        return;
                    }
                } else if (editingItem) {
                    delete payload.password;
                }
            }

            if (endpoint === '/api/gallery-events') {
                payload.photos = parseGalleryPhotos(payload.photos, payload.image);
                if (payload.photos.length === 0) {
                    alert('Please upload at least one photo before saving.');
                    return;
                }
                if (!payload.image) {
                    payload.image = payload.photos[0].src;
                }

                if (!payload.eventName || payload.eventName.trim() === '') {
                    payload.eventName = payload.department ? `${payload.department.toUpperCase()} Photo` : 'Gallery Photo';
                }
                if (!payload.date || payload.date === '') {
                    payload.date = new Date().toISOString().split('T')[0];
                }
            }

            const res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            // Check for token expiry (403 Forbidden)
            if (handleTokenExpiry(res.status)) {
                return;
            }

            if (res.ok) {
                const savedItem = await res.json();
                if (editingItem) {
                    setter(prev => prev.map(item => item._id === editingItem._id ? (savedItem.data || savedItem) : item));
                } else {
                    setter(prev => [...prev, (savedItem.data || savedItem)]);
                }
                setEditingItem(null);
                setForm(resetForm);
                setShowModal(false);
                // Refresh both course lists if a course was added/updated to ensure consistency if categories changed
                if (endpoint.includes('courses')) {
                    fetchData('research-courses');
                }
                if (endpoint === '/api/news-events' || endpoint === '/api/department-labs' || endpoint === '/api/faculty') {
                    clearApiCache('/api/departments');
                }
                alert('Item saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                console.error('Save failed:', errorData);
                alert(`Failed to save: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving item');
        }
    };

    const startEdit = (item, setForm) => {
        setEditingItem(item);
        // Exclude _id, __v, and password from form
        const { _id, __v, createdAt, updatedAt, password, ...formData } = item;
        // Adjust date fields for inputs if necessary
        if (formData.startDate) formData.startDate = formData.startDate.split('T')[0];
        if (formData.endDate) formData.endDate = formData.endDate.split('T')[0];

        setForm(prev => ({ ...prev, ...formData, password: '' }));
        setShowModal(true);
    };

    const closeModal = () => {
        setShowModal(false);
        setEditingItem(null);
        setShowUserFormPassword(false);
        // Reset forms based on active tab would be ideal, but for now relies on state existing
    };

    const handleSinglePasswordSubmit = async (e) => {
        e.preventDefault();
        if (!passwordModalUser) return;
        if (String(singlePasswordValue).trim().length < 4) {
            alert('Password must be at least 4 characters long.');
            return;
        }

        setSinglePasswordSaving(true);
        try {
            const resData = await updateUserAccount(passwordModalUser._id, {
                password: singlePasswordValue
            });
            const updatedUser = resData.data || resData;
            setUsers(prev => prev.map(u => u._id === passwordModalUser._id ? updatedUser : u));
            alert(`Password updated for "${passwordModalUser.username}".`);
            setPasswordModalUser(null);
            setSinglePasswordValue('');
            setShowSinglePassword(false);
        } catch (err) {
            if (handleTokenExpiry(err.status)) return;
            alert(err.message || 'Failed to update user password');
        } finally {
            setSinglePasswordSaving(false);
        }
    };

    const handleBulkPasswordAssign = async (e) => {
        e.preventDefault();
        if (String(bulkPasswordForm.password).trim().length < 4) {
            alert('Default password must be at least 4 characters long.');
            return;
        }

        const currentIdentity = getCurrentAdminIdentity();
        const targetUsers = getBulkTargetUsers(users, {
            scope: bulkPasswordForm.scope,
            role: bulkPasswordForm.role,
            selectedIds: selectedUserIds,
            excludeCurrentUser: bulkPasswordForm.excludeCurrentUser,
            currentIdentity
        });

        if (targetUsers.length === 0) {
            alert('No matching accounts selected for default password assignment.');
            return;
        }

        const scopeLabel = bulkPasswordForm.scope === 'all'
            ? 'ALL logins'
            : bulkPasswordForm.scope === 'role'
                ? `all "${bulkPasswordForm.role}" logins`
                : `${targetUsers.length} selected login(s)`;

        if (!window.confirm(`Assign this password to ${scopeLabel} (${targetUsers.length} account(s))? All affected accounts will immediately use this password.`)) {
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
            });
            await fetchData('users');
            setBulkPasswordForm(prev => ({ ...prev, password: '' }));
            setShowBulkPassword(false);
            if (bulkPasswordForm.scope === 'selected') {
                setSelectedUserIds([]);
            }
            alert(result.message || `Password updated for ${targetUsers.length} login(s).`);
        } catch (err) {
            if (handleTokenExpiry(err.status)) return;
            alert(err.message || 'Failed to assign default password');
        } finally {
            setBulkPasswordSaving(false);
        }
    };

    // Admission Specific
    const handleUpdateAdmissionStatus = async (id, newStatus) => {
        try {
            const response = await fetch(`${API_BASE_URL}/api/admissions/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus }),
            });
            if (response.ok) {
                setAdmissions(prev => prev.map(a => a._id === id ? { ...a, status: newStatus } : a));
            } else {
                alert('Failed to update status');
            }
        } catch (error) {
            console.error(error);
            alert('Error updating status');
        }
    };

    // Generic Form Status Update Helper
    const handleUpdateFormStatus = async (endpoint, id, newStatus, setter) => {
        try {
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${API_BASE_URL}${endpoint}/${id}`, {
                method: 'PUT',
                headers,
                body: JSON.stringify({ status: newStatus })
            });
            if (res.ok) {
                setter(prev => prev.map(item => item._id === id ? { ...item, status: newStatus } : item));
            } else {
                alert('Failed to update status');
            }
        } catch (err) {
            console.error(err);
            alert('Error updating status');
        }
    };

    // Generic CSV Export Helper
    const exportTableToCsv = (filename, rows) => {
        if (!rows || !rows.length) {
            alert('No data available to export');
            return;
        }
        try {
            const keys = Object.keys(rows[0]).filter(k => k !== '__v' && k !== 'password');
            const separator = ',';
            const csvContent =
                keys.join(separator) +
                '\n' +
                rows.map(row => {
                    return keys.map(k => {
                        let cell = row[k] === null || row[k] === undefined ? '' : row[k];
                        if (typeof cell === 'object') cell = JSON.stringify(cell);
                        cell = String(cell).replace(/"/g, '""');
                        if (cell.search(/("|,|\n)/g) >= 0) {
                            cell = `"${cell}"`;
                        }
                        return cell;
                    }).join(separator);
                }).join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.setAttribute('download', `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (e) {
            console.error('Export CSV error:', e);
            alert('Failed to export CSV');
        }
    };

    // Department Specific Fetching
    const fetchDepartmentData = async (deptSlug, tab) => {
        setLoading(true);
        try {
            if (tab === 'faculty') {
                const res = await fetch(`${API_BASE_URL}/api/faculty?department=${deptSlug}`, { cache: 'no-store' });
                if (res.ok) setDeptFaculty(await res.json());
            } else if (tab === 'gallery') {
                const res = await fetch(`${API_BASE_URL}/api/departments/${deptSlug}/gallery`, { cache: 'no-store' });
                if (res.ok) {
                    const data = await res.json();
                    setDeptGallery({
                        events: Array.isArray(data?.events) ? data.events : (Array.isArray(data) ? data : []),
                        images: Array.isArray(data?.images) ? data.images : [],
                        departmentGallery: Array.isArray(data?.departmentGallery) ? data.departmentGallery : []
                    });
                }
            } else if (tab === 'events') {
                const res = await fetch(`${API_BASE_URL}/api/departments/${deptSlug}/events`, { cache: 'no-store' });
                if (res.ok) setDeptEvents(await res.json());
            } else if (tab === 'labs') {
                const res = await fetch(`${API_BASE_URL}/api/departments/${deptSlug}/labs`, { cache: 'no-store' });
                if (res.ok) {
                    const data = await res.json();
                    setDeptLabs(Array.isArray(data) ? data : []);
                }
            } else if (tab === 'mou') {
                const res = await fetch(`${API_BASE_URL}/api/departments/${encodeURIComponent(deptSlug)}/mou`, { cache: 'no-store' });
                if (res.ok) {
                    const data = await res.json();
                    setDeptMous(Array.isArray(data?.items) ? data.items : (Array.isArray(data) ? data : []));
                }
            }
        } catch (err) {
            console.error("Error fetching department data:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'departments' && selectedDepartment) {
            fetchDepartmentData(selectedDepartment.slug, deptTab);
        }
    }, [deptTab, selectedDepartment, activeTab]);

    const handleFacultySubmit = async (e) => {
        e.preventDefault();
        try {
            const url = editingItem
                ? `${API_BASE_URL}/api/faculty/${editingItem._id}`
                : `${API_BASE_URL}/api/faculty`;
            const method = editingItem ? 'PUT' : 'POST';

            const payload = { ...facultyForm, department: selectedDepartment.slug };

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const saved = await res.json();
                if (editingItem) {
                    setDeptFaculty(prev => prev.map(item => item._id === editingItem._id ? saved : item));
                } else {
                    setDeptFaculty(prev => [...prev, saved]);
                }
                closeModal();
                setFacultyForm({ name: '', designation: '', department: '', image: '', qualification: '', experience: '', email: '', researchArea: '', order: 0 });
            } else {
                alert('Failed to save faculty');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving faculty');
        }
    };

    const deleteFaculty = async (id) => {
        if (!window.confirm('Are you sure?')) return;
        try {
            const res = await fetch(`${API_BASE_URL}/api/faculty/${id}`, { method: 'DELETE' });
            if (res.ok) {
                setDeptFaculty(prev => prev.filter(item => item._id !== id));
            }
        } catch (err) {
            console.error(err);
        }
    };

    // Render Helpers
    const renderTabButton = (id, label) => (
        <button
            onClick={() => { setActiveTab(id); setEditingItem(null); }}
            className={`admin-tab-btn ${activeTab === id ? 'active' : ''}`}
        >
            {label}
        </button>
    );

    const renderSingletonForm = (data, setter, endpoint, fields) => {
        const handleSubmit = async (e) => {
            e.preventDefault();
            if (!window.confirm('Save changes?')) return;
            try {
                const res = await fetch(`${API_BASE_URL}${endpoint}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (res.ok) {
                    const updated = await res.json();
                    setter(updated);
                    alert('Updated successfully');
                } else {
                    const err = await res.json();
                    alert('Failed to update: ' + (err.error || 'Unknown error'));
                }
            } catch (err) {
                console.error(err);
                alert('Error updating');
            }
        };

        if (loading && !data) return <p>Loading...</p>;
        const formData = data || {};

        return (
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1rem', maxWidth: '800px', background: 'var(--bg-section)', padding: '2rem', borderRadius: '1rem', border: '1px solid var(--glass-border)' }}>
                {fields.map(field => {
                    if (field.type === 'header') {
                        return <h3 key={field.label} style={{ marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', color: 'var(--text-highlight)' }}>{field.label}</h3>;
                    }
                    if (field.type === 'image') {
                        return (
                            <div key={field.key}>
                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>{field.label}</label>
                                <ImageUpload value={formData[field.key] || ''} onUpload={(url) => setter({ ...formData, [field.key]: url })} />
                            </div>
                        );
                    } else if (field.type === 'textarea' || field.type === 'richtext') {
                        return (
                            <HtmlContentBuilder
                                key={field.key}
                                label={field.label}
                                value={formData[field.key] || ''}
                                onChange={(val) => setter({ ...formData, [field.key]: val })}
                            />
                        );
                    } else {
                        return (
                            <div key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{field.label}</label>
                                <input
                                    type={field.type || 'text'}
                                    value={formData[field.key] || ''}
                                    onChange={e => setter({ ...formData, [field.key]: e.target.value })}
                                    className="custom-input"
                                    style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                                />
                            </div>
                        );
                    }
                })}
                <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>Save Changes</button>
            </form>
        );
    };

    const renderInput = (label, name, value, onChange, type = "text", required = true) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{label}</label>
            {type === 'color' ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', width: '100%', minWidth: 0 }}>
                    <input
                        type="color"
                        value={value || '#ffffff'}
                        onChange={onChange}
                        style={{ width: '45px', height: '40px', border: 'none', borderRadius: '6px', cursor: 'pointer', background: 'transparent', flexShrink: 0 }}
                    />
                    <input
                        type="text"
                        value={value || '#ffffff'}
                        onChange={onChange}
                        style={{
                            flex: 1,
                            width: '100%',
                            minWidth: 0,
                            boxSizing: 'border-box',
                            padding: '0.8rem',
                            borderRadius: '8px',
                            border: '1px solid var(--glass-border)',
                            background: 'var(--bg-section)',
                            color: 'var(--text-main)',
                            outline: 'none'
                        }}
                    />
                </div>
            ) : type === 'textarea' ? (
                <textarea
                    value={value ?? ''}
                    onChange={onChange}
                    required={required}
                    rows={3}
                    style={{
                        width: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        padding: '0.8rem',
                        borderRadius: '8px',
                        border: '1px solid var(--glass-border)',
                        background: 'var(--bg-section)',
                        color: 'var(--text-main)',
                        outline: 'none',
                        resize: 'vertical',
                        fontFamily: 'inherit',
                        lineHeight: 1.5
                    }}
                />
            ) : (
                <input
                    type={type}
                    value={value ?? ''}
                    onChange={onChange}
                    required={required}
                    style={{
                        width: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        padding: '0.8rem',
                        borderRadius: '8px',
                        border: '1px solid var(--glass-border)',
                        background: 'var(--bg-section)',
                        color: 'var(--text-main)',
                        outline: 'none'
                    }}
                />
            )}
        </div>
    );

    const renderActionButtons = (item, setForm) => (
        <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
                onClick={() => startEdit(item, setForm)}
                style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}
            >
                Edit
            </button>
            <button
                onClick={() => {
                    let endpoint, setter;
                    switch (activeTab) {
                        case 'hero': endpoint = '/api/hero-slides'; setter = setHeroSlides; break;
                        case 'programs': endpoint = '/api/programs'; setter = setPrograms; break;
                        case 'news': endpoint = '/api/news-events'; setter = setNewsEvents; break;
                        case 'placement': endpoint = '/api/placement-partners'; setter = setPlacements; break;
                        case 'gallery': endpoint = '/api/gallery-events'; setter = setGallery; break;
                        case 'video-gallery': endpoint = '/api/video-gallery'; setter = setVideos; break;
                        case 'grievances': endpoint = '/api/grievances'; setter = setGrievances; break;
                        case 'about': endpoint = '/api/faculty-stats'; setter = setFacultyStats; break;
                        case 'beliefs': endpoint = '/api/core-beliefs'; setter = setCoreBeliefs; break;

                        case 'leadership':
                        case 'administration':
                        case 'governance':
                        case 'chairperson':
                        case 'secretary':
                        case 'correspondent':
                        case 'principal':
                        case 'deans':
                        case 'founder':
                        case 'management': endpoint = '/api/management-team'; setter = setManagementMembers; break;
                        case 'departments': endpoint = '/api/departments'; setter = setDepartments; break;
                        case 'resources': endpoint = '/api/resources'; setter = setResources; break;
                        case 'pages': endpoint = '/api/pages'; setter = setPages; break;
                        case 'research-items': endpoint = '/api/research-items'; setter = setResearchItems; break;
                        case 'careers': endpoint = '/api/careers'; setter = setCareers; break;
                        case 'life-of-EASA': endpoint = '/api/life-at-EASA'; setter = setLifeOfEASA; break;
                        case 'sdgs': endpoint = '/api/sdgs'; setter = setSdgs; break;
                        default: return;
                    }
                    handleGenericDelete(item._id, endpoint, setter);
                }}
                style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}
            >
                Delete
            </button>
        </div>
    );

    const handleUpdateMissionVision = async (newData) => {
        try {
            const res = await fetch(`${API_BASE_URL}/api/mission-vision`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newData)
            });
            if (res.ok) {
                const updated = await res.json();
                setMissionVision(updated);
                alert('Updated successfully');
            } else {
                alert('Failed to update');
            }
        } catch (err) {
            console.error(err);
        }
    };

    const addMissionPoint = () => {
        if (!missionForm.point) return;
        const updated = { ...missionVision, mission: [...(missionVision?.mission || []), missionForm.point] };
        handleUpdateMissionVision(updated);
        setMissionForm({ point: '' });
    };

    const deleteMissionPoint = (index) => {
        const updated = { ...missionVision, mission: (missionVision?.mission || []).filter((_, i) => i !== index) };
        handleUpdateMissionVision(updated);
    };

    // SDG Specific Handlers
    const handleSdgEdit = (item) => {
        setEditingItem(item);
        setSdgForm({
            goalNumber: item.goalNumber || '',
            title: item.title || '',
            subTitle: item.subTitle || '',
            color: item.color || '#10B981',
            bgLight: item.bgLight || 'rgba(16, 185, 129, 0.08)',
            icon: item.icon || '',
            image: item.image || '',
            policies: item.policies || 0,
            mediaCoverage: item.mediaCoverage || 0,
            events: item.events || 0,
            description: item.description || '',
            initiatives: Array.isArray(item.initiatives) ? item.initiatives.join('\n') : (item.initiatives || ''),
            metricValue: item.metric?.value || item.metricValue || '',
            metricLabel: item.metric?.label || item.metricLabel || '',
            category: item.category || 'goal',
            order: item.order || 0
        });
        setShowModal(true);
    };

    const handleSdgSubmit = async (e) => {
        e.preventDefault();
        if (!sdgForm.title?.trim()) {
            alert('Please enter a Title for this SDG Goal / Initiative');
            return;
        }
        if (!sdgForm.image?.trim()) {
            alert('Please provide or upload an SDG image');
            return;
        }

        const initiativesArray = typeof sdgForm.initiatives === 'string'
            ? sdgForm.initiatives.split('\n').map(s => s.trim()).filter(Boolean)
            : (Array.isArray(sdgForm.initiatives) ? sdgForm.initiatives : []);

        const payload = {
            goalNumber: sdgForm.goalNumber,
            title: sdgForm.title,
            subTitle: sdgForm.subTitle,
            color: sdgForm.color,
            bgLight: sdgForm.bgLight || `${sdgForm.color}14`,
            icon: sdgForm.icon,
            image: sdgForm.image,
            policies: Number(sdgForm.policies) || 0,
            mediaCoverage: Number(sdgForm.mediaCoverage) || 0,
            events: Number(sdgForm.events) || 0,
            description: sdgForm.description,
            initiatives: initiativesArray,
            metric: {
                value: sdgForm.metricValue,
                label: sdgForm.metricLabel
            },
            category: sdgForm.category || 'goal',
            order: Number(sdgForm.order) || 0
        };

        try {
            const url = editingItem
                ? `${API_BASE_URL}/api/sdgs/${editingItem._id}`
                : `${API_BASE_URL}/api/sdgs`;
            const method = editingItem ? 'PUT' : 'POST';

            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const saved = await res.json();
                if (editingItem) {
                    setSdgs(prev => prev.map(s => s._id === editingItem._id ? saved : s));
                } else {
                    setSdgs(prev => [...prev, saved]);
                }
                setShowModal(false);
                setEditingItem(null);
                setSdgForm({
                    goalNumber: 'SDG 01',
                    title: '',
                    subTitle: '',
                    color: '#10B981',
                    bgLight: 'rgba(16, 185, 129, 0.08)',
                    icon: '',
                    image: '',
                    policies: 0,
                    mediaCoverage: 0,
                    events: 0,
                    description: '',
                    initiatives: '',
                    metricValue: '',
                    metricLabel: '',
                    category: 'goal',
                    order: 1
                });
                alert(editingItem ? 'SDG Goal & Image updated successfully!' : 'SDG Goal created successfully!');
            } else {
                const errData = await res.json().catch(() => ({}));
                alert('Failed to save SDG: ' + (errData.error || res.statusText));
            }
        } catch (err) {
            console.error('Error saving SDG:', err);
            alert('Error saving SDG item: ' + err.message);
        }
    };

    const handleQuickImageUpdate = async (item, newImageUrl) => {
        if (!newImageUrl) return;
        try {
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(`${API_BASE_URL}/api/sdgs/${item._id}`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ image: newImageUrl })
            });
            if (res.ok) {
                setSdgs(prev => prev.map(s => s._id === item._id ? { ...s, image: newImageUrl } : s));
                alert(`Successfully updated image for ${item.goalNumber || item.title}!`);
            } else {
                alert('Failed to update image on server');
            }
        } catch (err) {
            console.error('Error updating SDG image:', err);
            alert('Error updating image: ' + err.message);
        }
    };

    // Career Specific Handlers
    const startEditCareer = (item) => {
        setEditingItem(item);
        setCareerForm({
            ...item,
            requirements: item.requirements ? item.requirements.join('\n') : '',
            responsibilities: item.responsibilities ? item.responsibilities.join('\n') : '',
            closingDate: item.closingDate ? item.closingDate.split('T')[0] : ''
        });
        setShowModal(true);
    };

    const startEditFaculty = (item) => {
        setEditingItem(item);
        setFacultyForm({ ...item, department: selectedDepartment.slug });
        setShowModal(true);
    };

    // Department Specific Handlers
    // Gallery Event Handlers
    const startEditGalleryEvent = (item) => {
        setEditingItem(item);
        const photoUrl = (item.photos && item.photos.length > 0) ? (item.photos[0].src || item.photos[0].url || '') : (item.image || '');
        setGalleryEventForm({
            ...item,
            image: photoUrl,
            department: item.department || '',
            date: item.date ? String(item.date).split('T')[0] : '',
            shortDescription: item.shortDescription || '',
            photos: JSON.stringify(parseGalleryPhotos(item.photos, photoUrl), null, 2)
        });
        setShowModal(true);
    };

    const handleGalleryEventSubmit = async (e) => {
        e.preventDefault();
        try {
            const normalizedPhotos = parseGalleryPhotos(galleryEventForm.photos, galleryEventForm.image);
            if (normalizedPhotos.length === 0) {
                alert('Please upload at least one photo before saving.');
                return;
            }

            const payload = {
                ...galleryEventForm,
                department: galleryEventForm.department || '',
                image: galleryEventForm.image || normalizedPhotos[0].src,
                eventName: galleryEventForm.eventName?.trim() || (galleryEventForm.department ? `${getDepartmentDisplayName(galleryEventForm.department)} Photo` : 'Gallery Photo'),
                date: galleryEventForm.date || new Date().toISOString().split('T')[0],
                photos: normalizedPhotos
            };

            const url = editingItem
                ? `${API_BASE_URL}/api/gallery-events/${editingItem._id}`
                : `${API_BASE_URL}/api/gallery-events`;
            const method = editingItem ? 'PUT' : 'POST';

            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const saved = await res.json();
                clearApiCache('/api/gallery-events');
                clearApiCache('/api/departments');
                if (editingItem) {
                    setGallery(prev => prev.map(item => item._id === editingItem._id ? (saved.data || saved) : item));
                } else {
                    setGallery(prev => [(saved.data || saved), ...prev]);
                }
                closeModal();
                setGalleryEventForm({ eventName: '', date: '', photos: '[]', image: '', shortDescription: '', department: '' });
                alert('Gallery photo saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to save gallery event: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving gallery event');
        }
    };

    const handleDeptGallerySubmit = async (e) => {
        e.preventDefault();
        if (!selectedDepartment?.slug) return;
        const normalizedPhotos = parseGalleryPhotos(galleryEventForm.photos, galleryEventForm.image);
        if (normalizedPhotos.length === 0) {
            alert('Please upload at least one department photo before saving.');
            return;
        }

        try {
            const payload = {
                ...galleryEventForm,
                department: selectedDepartment.slug,
                image: galleryEventForm.image || normalizedPhotos[0].src,
                eventName: galleryEventForm.eventName?.trim() || `${selectedDepartment.name} Gallery`,
                date: galleryEventForm.date || new Date().toISOString().split('T')[0],
                photos: normalizedPhotos
            };

            const url = editingItem
                ? `${API_BASE_URL}/api/departments/${selectedDepartment.slug}/gallery/${editingItem._id}`
                : `${API_BASE_URL}/api/departments/${selectedDepartment.slug}/gallery`;
            const method = editingItem ? 'PUT' : 'POST';

            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            let res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            // Fallback to /api/gallery-events when a live backend hasn't deployed /api/departments/:slug/gallery writes yet
            if (res.status === 404) {
                const fallbackUrl = editingItem
                    ? `${API_BASE_URL}/api/gallery-events/${editingItem._id}`
                    : `${API_BASE_URL}/api/gallery-events`;
                res = await fetch(fallbackUrl, {
                    method,
                    headers,
                    body: JSON.stringify(payload)
                });
            }

            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;

            if (res.ok) {
                clearApiCache('/api/departments');
                clearApiCache('/api/gallery-events');
                closeModal();
                setGalleryEventForm({ eventName: '', date: '', photos: '[]', image: '', shortDescription: '', department: selectedDepartment.slug });
                await fetchDepartmentData(selectedDepartment.slug, 'gallery');
                alert('Department gallery photo saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to save department photo: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving department gallery photo');
        }
    };

    const handleDeleteDeptGalleryPhoto = async (photoId) => {
        if (!selectedDepartment?.slug || !window.confirm('Are you sure you want to delete this gallery photo?')) return;
        try {
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            let res = await fetch(`${API_BASE_URL}/api/departments/${selectedDepartment.slug}/gallery/${photoId}`, {
                method: 'DELETE',
                headers
            });
            if (res.status === 404) {
                res = await fetch(`${API_BASE_URL}/api/gallery-events/${photoId}`, {
                    method: 'DELETE',
                    headers
                });
                if (res.status === 404) {
                    res = await fetch(`${API_BASE_URL}/api/gallery-images/${photoId}`, {
                        method: 'DELETE',
                        headers
                    });
                }
            }
            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;
            if (res.ok) {
                clearApiCache('/api/departments');
                clearApiCache('/api/gallery-events');
                await fetchDepartmentData(selectedDepartment.slug, 'gallery');
                alert('Gallery photo deleted successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to delete photo: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error deleting gallery photo');
        }
    };

    const handleDeptMouSubmit = async (e) => {
        e.preventDefault();
        if (!selectedDepartment?.slug) return;
        const partner = String(deptMouForm.partner || '').trim();
        const purpose = String(deptMouForm.purpose || '').trim();
        if (!partner || !purpose) {
            alert('Please enter both Partner Organization Name and Collaboration Purpose.');
            return;
        }

        try {
            const payload = {
                partner,
                purpose,
                year: String(deptMouForm.year || '').trim(),
                benefits: String(deptMouForm.benefits || '').trim(),
                logo: String(deptMouForm.logo || '').trim(),
                documentUrl: String(deptMouForm.documentUrl || '').trim()
            };

            const mouId = editingItem?._id || (editingItem?.isStatic ? `static-${editingItem._staticIndex}` : '');
            const url = mouId
                ? `${API_BASE_URL}/api/departments/${encodeURIComponent(selectedDepartment.slug)}/mou/${encodeURIComponent(mouId)}`
                : `${API_BASE_URL}/api/departments/${encodeURIComponent(selectedDepartment.slug)}/mou`;
            const method = mouId ? 'PUT' : 'POST';

            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) headers['Authorization'] = `Bearer ${token}`;

            const res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;

            if (res.ok) {
                const savedData = await res.json().catch(() => ({}));
                clearApiCache('/api/departments');
                closeModal();
                setDeptMouForm({ partner: '', purpose: '', year: '', benefits: '', logo: '', documentUrl: '' });
                if (Array.isArray(savedData?.items)) {
                    setDeptMous(savedData.items);
                } else {
                    await fetchDepartmentData(selectedDepartment.slug, 'mou');
                }
                await fetchData('departments');
                alert('Industry collaboration saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                const hint = res.status === 404
                    ? 'Backend route not found — please ensure the updated backend server is deployed and restarted.'
                    : (errorData.error || 'Unknown error');
                alert(`Failed to save industry collaboration: ${hint}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving industry collaboration');
        }
    };

    const handleDeleteDeptMou = async (mouId) => {
        if (!selectedDepartment?.slug || !window.confirm('Are you sure you want to delete this Industry Collaboration / MoU?')) return;
        try {
            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
            const res = await fetch(`${API_BASE_URL}/api/departments/${encodeURIComponent(selectedDepartment.slug)}/mou/${encodeURIComponent(mouId)}`, {
                method: 'DELETE',
                headers
            });
            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;
            if (res.ok) {
                const delData = await res.json().catch(() => ({}));
                clearApiCache('/api/departments');
                if (Array.isArray(delData?.items)) {
                    setDeptMous(delData.items);
                } else {
                    await fetchDepartmentData(selectedDepartment.slug, 'mou');
                }
                await fetchData('departments');
                alert('Industry collaboration deleted successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to delete industry collaboration: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error deleting industry collaboration');
        }
    };

    const startEditDepartment = (item) => {
        setEditingItem(item);

        const existingPso = Array.isArray(item.pso) ? item.pso : [];
        const existingPo = Array.isArray(item.po) ? item.po : [];

        setDeptForm({
            ...item,
            vision: Array.isArray(item.vision) ? item.vision.join('\n') : (item.vision || ''),
            mission: Array.isArray(item.mission) ? item.mission.join('\n') : (item.mission || ''),
            peo: Array.isArray(item.peo) ? item.peo.join('\n') : (item.peo || ''),
            pso: existingPso.length > 0 ? existingPso.join('\n') : '',
            po: existingPo.length > 0 ? existingPo.join('\n') : '',
            quickFacts: JSON.stringify(item.quickFacts || [], null, 2),
            milestones: JSON.stringify(item.milestones || [], null, 2),
            coreValues: JSON.stringify(item.coreValues || [], null, 2),
            gallery: parseGalleryPhotos(item.gallery),
            mou: normalizeMouList(item.mou),
            mouCustomized: Boolean(item.mouCustomized),
            hod: item.hod || { name: '', designation: '', image: '', message: '' }
        });
        setDeptTab('details');
        setShowModal(true);
    };

    const handleDepartmentSubmit = async (e) => {
        e.preventDefault();
        let parsedQuickFacts = [];
        let parsedMilestones = [];
        let parsedCoreValues = [];
        try {
            parsedQuickFacts = typeof deptForm.quickFacts === 'string'
                ? (deptForm.quickFacts.trim() ? JSON.parse(deptForm.quickFacts) : [])
                : (deptForm.quickFacts || []);
            parsedMilestones = typeof deptForm.milestones === 'string'
                ? (deptForm.milestones.trim() ? JSON.parse(deptForm.milestones) : [])
                : (deptForm.milestones || []);
            parsedCoreValues = typeof deptForm.coreValues === 'string'
                ? (deptForm.coreValues.trim() ? JSON.parse(deptForm.coreValues) : [])
                : (deptForm.coreValues || []);
        } catch (jsonErr) {
            console.error(jsonErr);
            alert('Error: Check your JSON format for Quick Facts, Milestones, or Core Values.');
            return;
        }

        try {
            const {
                _id, __v, createdAt: _createdAt, updatedAt: _updatedAt,
                mou: _rawMou, mouCustomized: _rawMouCustomized,
                ...cleanDeptForm
            } = deptForm;
            const splitLines = (val) => (Array.isArray(val) ? val : String(val || '').split('\n'))
                .map(item => String(item || '').trim())
                .filter(Boolean);
            const normalizedMous = normalizeMouList(deptForm.mou);

            const payload = {
                ...cleanDeptForm,
                mission: splitLines(deptForm.mission),
                peo: splitLines(deptForm.peo),
                pso: splitLines(deptForm.pso),
                po: splitLines(deptForm.po),
                quickFacts: parsedQuickFacts,
                milestones: parsedMilestones,
                coreValues: parsedCoreValues,
                gallery: parseGalleryPhotos(deptForm.gallery).map(g => ({
                    src: g.src,
                    caption: g.caption || '',
                    title: g.caption || ''
                })),
                ...(deptForm.mouCustomized || normalizedMous.length > 0
                    ? { mou: normalizedMous, mouCustomized: true }
                    : {})
            };

            const url = editingItem
                ? `${API_BASE_URL}/api/departments/${editingItem._id}`
                : `${API_BASE_URL}/api/departments`;
            // Use PATCH for edits so departmentsRouter.put('/:slug') on un-updated backends cannot hijack ObjectId updates
            const method = editingItem ? 'PATCH' : 'POST';

            const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
            const headers = { 'Content-Type': 'application/json' };
            if (token) {
                headers['Authorization'] = `Bearer ${token}`;
            }

            const res = await fetch(url, {
                method,
                headers,
                body: JSON.stringify(payload)
            });

            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) {
                return;
            }

            if (res.ok) {
                const saved = await res.json();
                if (editingItem && saved && saved.departmentSlug && !saved.name) {
                    alert('Failed to update department: Server routed the request to DepartmentData instead of Department. Please ensure the updated backend is deployed.');
                    return;
                }

                // If the live backend still uses the old Department schema (no gallery array returned),
                // persist newly added photos to /api/gallery-events so they appear on the website immediately.
                const deptSlugForGallery = saved?.slug || payload.slug || editingItem?.slug;
                if (payload.gallery.length > 0 && !Array.isArray(saved?.gallery) && deptSlugForGallery) {
                    try {
                        const existingRes = await fetch(`${API_BASE_URL}/api/departments/${encodeURIComponent(deptSlugForGallery)}/gallery`, { cache: 'no-store' });
                        const existingData = existingRes.ok ? await existingRes.json() : {};
                        const existingUrls = new Set();
                        (Array.isArray(existingData?.events) ? existingData.events : []).forEach(ev => {
                            if (ev?.image) existingUrls.add(String(ev.image).trim());
                            if (Array.isArray(ev?.photos)) {
                                ev.photos.forEach(p => {
                                    const s = typeof p === 'string' ? p : (p?.src || p?.url || p?.image);
                                    if (s) existingUrls.add(String(s).trim());
                                });
                            }
                        });
                        (Array.isArray(existingData?.images) ? existingData.images : []).forEach(img => {
                            const s = typeof img === 'string' ? img : (img?.src || img?.url || img?.image);
                            if (s) existingUrls.add(String(s).trim());
                        });

                        const newPhotos = payload.gallery.filter(p => p?.src && !existingUrls.has(String(p.src).trim()));
                        if (newPhotos.length > 0) {
                            await fetch(`${API_BASE_URL}/api/gallery-events`, {
                                method: 'POST',
                                headers,
                                body: JSON.stringify({
                                    department: deptSlugForGallery,
                                    eventName: `${saved?.name || payload.name || deptSlugForGallery} Gallery`,
                                    date: new Date().toISOString().split('T')[0],
                                    image: newPhotos[0].src,
                                    photos: newPhotos
                                })
                            });
                        }
                    } catch (galleryFallbackErr) {
                        console.error('Fallback department gallery sync failed:', galleryFallbackErr);
                    }
                }

                clearApiCache('/api/departments');
                clearApiCache('/api/gallery-events');
                if (editingItem) {
                    setDepartments(prev => prev.map(item => item._id === editingItem._id ? saved : item));
                } else {
                    setDepartments(prev => [...prev, saved]);
                }
                closeModal();
                setDeptForm({
                    slug: '', name: '', heroImage: '', overview: '', brochure: '',
                    studentCount: '', facultyCount: '', labCount: '',
                    vision: '', mission: '', peo: '', pso: '', po: '',
                    quickFacts: '[]', milestones: '[]', coreValues: '[]',
                    gallery: [],
                    mou: [],
                    mouCustomized: false,
                    hod: { name: '', designation: '', image: '', message: '' }
                });
                await fetchData('departments');
                alert('Department saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                console.error('Department save failed:', errorData);
                alert(`Failed to save department: ${errorData.error || errorData.message || res.statusText || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving department: ' + (err.message || 'Network error'));
        }
    };

    const startEditPage = (item) => {
        setEditingItem(item);
        setPageForm({
            ...item,
            sections: JSON.stringify(item.sections || [], null, 2)
        });
        setShowModal(true);
    };

    const handlePageSubmit = async (e) => {
        e.preventDefault();
        try {
            const payload = {
                ...pageForm,
                sections: pageForm.sections ? JSON.parse(pageForm.sections) : []
            };

            const url = editingItem
                ? `${API_BASE_URL}/api/pages/${editingItem._id}`
                : `${API_BASE_URL}/api/pages`;
            const method = editingItem ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const saved = await res.json();
                if (editingItem) {
                    setPages(prev => prev.map(item => item._id === editingItem._id ? saved : item));
                } else {
                    setPages(prev => [...prev, saved]);
                }
                closeModal();
                setPageForm({ title: '', slug: '', subtitle: '', heroImage: '', content: '', sections: '[]' });
            } else {
                alert('Failed to save page');
            }
        } catch (err) {
            console.error(err);
            alert('Error: Check your JSON format for Sections.');
        }
    };

    const [openMenus, setOpenMenus] = useState({ forms: true, about: false, academics: false, campus: false });

    const toggleMenu = (menu) => {
        setOpenMenus(prev => ({ ...prev, [menu]: !prev[menu] }));
    };

    const renderGroup = (key, label, children) => (
        <div style={{ marginBottom: '0.5rem' }}>
            <button
                onClick={() => toggleMenu(key)}
                style={{
                    width: '100%',
                    padding: '0.8rem 1rem',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-highlight)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontWeight: 'bold',
                    fontSize: '0.95rem'
                }}
            >
                {label}
                <span>{openMenus[key] ? '▼' : '►'}</span>
            </button>
            {openMenus[key] && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    {children}
                </div>
            )}
        </div>
    );

    const handlePlacementSubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch(`${API_BASE_URL}/api/placement-page`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(placementData)
            });
            if (res.ok) {
                const saved = await res.json();
                setPlacementData(saved);
                alert('Placement Page Updated Successfully');
            } else {
                alert('Failed to save placement page');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving placement page');
        }
    };

    const handleFestPageSubmit = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch(`${API_BASE_URL}/api/fest-page`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(festPageData)
            });
            if (res.ok) {
                const saved = await res.json();
                setFestPageData(saved);
                alert('Fest Page Updated Successfully');
            } else {
                alert('Failed to save fest page');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving fest page');
        }
    };

    const getAuthHeaders = (includeJson = true) => {
        const token = localStorage.getItem('admin_token') || localStorage.getItem('authToken') || localStorage.getItem('token');
        const headers = includeJson ? { 'Content-Type': 'application/json' } : {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        return headers;
    };

    const openEditClubCell = (item) => {
        setEditingItem(item);
        setClubCellModalMode('item');
        setClubCellForm({
            name: item.name || '',
            slug: item.slug || '',
            category: item.category || 'Club',
            badge: item.badge || '',
            tagline: item.tagline || '',
            logo: item.logo || '',
            logos: Array.isArray(item.logos) ? item.logos : [],
            description: item.description || '',
            activitiesText: Array.isArray(item.activities) ? item.activities.join('\n') : '',
            registrationLink: item.registrationLink || '',
            coordinator: item.coordinator || '',
            order: item.order || 0
        });
        setShowModal(true);
    };

    const handleClubCellSubmit = async (e) => {
        e.preventDefault();
        const cleanName = String(clubCellForm.name || '').trim();
        if (!cleanName) {
            alert('Please enter a Club or Cell name.');
            return;
        }
        try {
            const payload = {
                name: cleanName,
                slug: String(clubCellForm.slug || '').trim() || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
                category: clubCellForm.category === 'Cell' ? 'Cell' : 'Club',
                badge: String(clubCellForm.badge || '').trim(),
                tagline: String(clubCellForm.tagline || '').trim(),
                logo: String(clubCellForm.logo || '').trim(),
                logos: Array.isArray(clubCellForm.logos) ? clubCellForm.logos.filter(Boolean) : [],
                description: String(clubCellForm.description || '').trim(),
                activities: String(clubCellForm.activitiesText || '').split('\n').map(s => s.trim()).filter(Boolean),
                registrationLink: String(clubCellForm.registrationLink || '').trim(),
                coordinator: String(clubCellForm.coordinator || '').trim(),
                order: Number(clubCellForm.order || 0),
                ...(editingItem?.events ? { events: editingItem.events } : {})
            };

            const targetId = editingItem?._id || editingItem?.slug;
            const url = targetId
                ? `${API_BASE_URL}/api/clubs-cells/${encodeURIComponent(targetId)}`
                : `${API_BASE_URL}/api/clubs-cells`;
            const method = targetId ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: getAuthHeaders(true),
                body: JSON.stringify(payload)
            });

            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;

            if (res.ok) {
                const saved = await res.json();
                clearApiCache('/api/clubs-cells');
                closeModal();
                setClubCellForm({
                    name: '', slug: '', category: 'Club', badge: '', tagline: '',
                    logo: '', logos: [], description: '', activitiesText: '',
                    registrationLink: '', coordinator: '', order: 0
                });
                if (selectedClubCell && (selectedClubCell.slug === saved.slug || selectedClubCell._id === saved._id)) {
                    setSelectedClubCell(saved);
                }
                await fetchData('clubs-cells');
                alert('Club / Cell saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to save Club / Cell: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving Club / Cell');
        }
    };

    const handleDeleteClubCell = async (item) => {
        if (!item?._id && !item?.slug) return;
        if (!window.confirm(`Are you sure you want to delete "${item.name}"?`)) return;
        try {
            const targetId = item._id || item.slug;
            const res = await fetch(`${API_BASE_URL}/api/clubs-cells/${encodeURIComponent(targetId)}`, {
                method: 'DELETE',
                headers: getAuthHeaders(false)
            });
            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;
            if (res.ok) {
                clearApiCache('/api/clubs-cells');
                if (selectedClubCell && (selectedClubCell._id === item._id || selectedClubCell.slug === item.slug)) {
                    setSelectedClubCell(null);
                }
                await fetchData('clubs-cells');
                alert('Deleted successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to delete: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error deleting item');
        }
    };

    const handleClubCellEventSubmit = async (e) => {
        e.preventDefault();
        if (!selectedClubCell) return;
        const cleanTitle = String(clubCellEventForm.title || '').trim();
        if (!cleanTitle) {
            alert('Please enter an event name / title.');
            return;
        }
        try {
            const targetId = selectedClubCell._id || selectedClubCell.slug;
            const eventId = editingClubCellEvent?._id ?? editingClubCellEvent?._idx;
            const url = (editingClubCellEvent && eventId !== undefined && eventId !== null)
                ? `${API_BASE_URL}/api/clubs-cells/${encodeURIComponent(targetId)}/events/${encodeURIComponent(eventId)}`
                : `${API_BASE_URL}/api/clubs-cells/${encodeURIComponent(targetId)}/events`;
            const method = editingClubCellEvent ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: getAuthHeaders(true),
                body: JSON.stringify({
                    date: String(clubCellEventForm.date || '').trim(),
                    title: cleanTitle,
                    description: String(clubCellEventForm.description || '').trim(),
                    images: Array.isArray(clubCellEventForm.images) ? clubCellEventForm.images.filter(Boolean) : []
                })
            });

            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;

            if (res.ok) {
                const updatedClub = await res.json();
                clearApiCache('/api/clubs-cells');
                closeModal();
                setEditingClubCellEvent(null);
                setClubCellEventForm({ date: '', title: '', description: '', images: [] });
                setSelectedClubCell(updatedClub);
                await fetchData('clubs-cells');
                alert('Event saved successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to save event: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error saving club/cell event');
        }
    };

    const handleDeleteClubCellEvent = async (ev, idx) => {
        if (!selectedClubCell) return;
        if (!window.confirm(`Delete event "${ev.title || ev.eventName}"?`)) return;
        try {
            const targetId = selectedClubCell._id || selectedClubCell.slug;
            const eventId = ev._id || idx;
            const res = await fetch(`${API_BASE_URL}/api/clubs-cells/${encodeURIComponent(targetId)}/events/${encodeURIComponent(eventId)}`, {
                method: 'DELETE',
                headers: getAuthHeaders(false)
            });
            if (handleTokenExpiry(res.status === 401 ? 403 : res.status)) return;
            if (res.ok) {
                const updatedClub = await res.json();
                clearApiCache('/api/clubs-cells');
                setSelectedClubCell(updatedClub);
                await fetchData('clubs-cells');
                alert('Event deleted successfully!');
            } else {
                const errorData = await res.json().catch(() => ({}));
                alert(`Failed to delete event: ${errorData.error || 'Unknown error'}`);
            }
        } catch (err) {
            console.error(err);
            alert('Error deleting event');
        }
    };

    const handleExportAdmissions = async () => {
        try {
            const token = localStorage.getItem('admin_token');
            const response = await fetch(`${API_BASE_URL}/api/admissions/export`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) throw new Error('Export failed');

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'admissions_list.csv';
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (error) {
            console.error('Download error:', error);
            alert('Failed to download CSV');
        }
    };

    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className="admin-container">
            {/* Mobile Sidebar Toggle */}
            <button
                className="hide-on-desktop"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                style={{
                    position: 'fixed', bottom: '20px', right: '20px', zIndex: 100,
                    background: 'var(--primary)', color: 'white', border: 'none',
                    borderRadius: '50%', width: '50px', height: '50px',
                    boxShadow: '0 4px 10px rgba(0,0,0,0.3)', fontSize: '1.5rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}
            >
                {sidebarOpen ? '×' : '☰'}
            </button>

            <div className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
                <div className="admin-sidebar-header">
                    <h1 className="text-gradient" style={{ fontSize: '1.5rem', marginBottom: '0.4rem' }}>Admin Panel</h1>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <a href="/" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textDecoration: 'none' }}>&larr; Website</a>
                        <span style={{ color: 'var(--glass-border)', fontSize: '0.75rem' }}>•</span>
                        <a href="/api/docs" target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: '#60a5fa', textDecoration: 'none', fontWeight: 600 }}>📖 API Docs</a>
                        <span style={{ color: 'var(--glass-border)', fontSize: '0.75rem' }}>•</span>
                        <a href="/health" target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: '#34d399', textDecoration: 'none', fontWeight: 600 }}>🟢 Health</a>
                    </div>
                </div>

                {renderGroup('forms', '📋 Form Submissions & Leads', (
                    <>
                        {renderTabButton('admissions', '🎓 Admissions')}
                        {renderTabButton('enquiries', '📩 General Enquiries')}
                        {renderTabButton('grievances', '⚖️ Grievances / Feedback')}
                        {renderTabButton('job-applications', '💼 Job Applications')}
                        {renderTabButton('counseling', '🧭 Career Counseling')}
                        {renderTabButton('startup-pitches', '🚀 Startup Pitches (EDC)')}
                        {renderTabButton('pac-feedback', '📊 PAC / Feedback')}
                        {renderTabButton('partner-connect', '🤝 Partner Connect (SDG)')}
                        {renderTabButton('newsletter', '📬 Newsletter Subs')}
                        {renderTabButton('alumni', '🎓 Alumni Registry')}
                        {renderTabButton('scholarships', '🏆 Scholarships')}
                        {renderTabButton('certificates', '📜 Certificate Collection')}
                    </>
                ))}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginBottom: '1rem', marginTop: '0.5rem' }}>
                    {renderTabButton('sessions', 'Academic Sessions')}
                    {renderTabButton('hero', 'Landing Hero Slider')}
                    {renderTabButton('pageHeroes', 'Page Hero Images')}
                    {renderTabButton('sports', 'Sports Facilities')}
                    {renderTabButton('news', 'News & Events')}
                    {renderTabButton('ticker-alerts', 'Ticker Alerts')}
                    {renderTabButton('fest', 'Dhruva Fest')}
                    {renderTabButton('gallery', 'Photo Gallery')}
                    {renderTabButton('video-gallery', 'Video Gallery')}
                    {renderTabButton('virtual-tour', 'Virtual Tour')}
                    {renderTabButton('moments', 'Moments / Highlights')}
                    {renderTabButton('advice', 'Student Advice')}
                    {renderTabButton('life-of-EASA', 'Life of EASA')}
                    {renderTabButton('clubs-cells', '🏛️ Clubs & Cells')}
                    {renderTabButton('pages', 'Custom Pages')}
                    {renderTabButton('library', 'Library Management')}
                    {renderTabButton('users', 'User Management')}
                </div>

                {renderGroup('about', 'About Us', (
                    <>
                        {renderTabButton('institution', 'Institution')}
                        {renderTabButton('beliefs', 'Core Values')}
                        {renderTabButton('mission', 'Institute Vision & Mission')}
                        {renderTabButton('leadership', 'Leadership (Hierarchy)')}
                        {renderTabButton('administration', 'Administration')}
                        {renderTabButton('sustainability', 'Sustainability')}
                        {renderTabButton('sdgs', '🌿 SDG Goals & Images')}

                        <div style={{ marginBottom: '0.5rem' }}>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.3rem', textTransform: 'uppercase', paddingLeft: '1rem' }}>Management Members</div>
                            {renderTabButton('founder', 'Founder')}
                            {renderTabButton('chairperson', 'Chairperson')}
                            {renderTabButton('secretary', 'Secretary')}
                            {renderTabButton('correspondent', 'Correspondent')}
                            {renderTabButton('principal', 'Principal')}
                            {renderTabButton('deans', 'Deans')}
                        </div>

                        {renderTabButton('news', 'Media & Press')}
                        {renderTabButton('milestones', 'Institute Milestones')}
                        {renderTabButton('governance', 'Governance')}
                        {renderTabButton('infrastructure', 'Infrastructure')}
                        {renderTabButton('community-outreach', 'Community Outreach')}
                    </>
                ))}

                {renderGroup('academics', 'Academics', (
                    <>
                        {renderTabButton('syllabus', '📖 Curriculum & Syllabus (Full Control)')}
                        {renderTabButton('departments', 'Departments')}
                        {renderTabButton('programs', 'Programs')}
                        {renderTabButton('research-courses', 'Research Courses')}
                    </>
                ))}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginTop: '1rem' }}>
                    {renderTabButton('placement', 'Placement Partners')}
                    {renderTabButton('placement-page', 'Placement Page Content')}
                    {renderTabButton('research-items', 'Research')}
                    {renderTabButton('careers', 'Careers (Job Posts)')}
                </div>
            </div>

            <div className="admin-main">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
                    <h2 style={{ fontSize: '2rem', margin: 0 }} className="text-gradient">
                        {(() => {
                            const titles = {
                                'syllabus': 'Autonomous Curriculum & Syllabus Manager (Full Control)',
                                'enquiries': 'General Enquiries',
                                'grievances': 'Grievances / Feedback',
                                'admissions': 'Admissions',
                                'job-applications': 'Job & Faculty Applications',
                                'counseling': 'Career Counseling & Higher Education Requests',
                                'startup-pitches': 'Startup & Incubation Pitches (EDC)',
                                'pac-feedback': 'PAC / Stakeholder Curriculum Feedback',
                                'partner-connect': 'SDG & Institutional Partner Connects',
                                'newsletter': 'Newsletter Subscribers',
                                'scholarships': 'Scholarships',
                                'certificates': 'Certificate Collection Applications',
                                'sessions': 'Sessions',
                                'hero': 'Hero Section',
                                'about': 'Faculty Stats',
                                'mission': 'Mission & Vision',
                                'beliefs': 'Core Beliefs',
                                'research-courses': 'Research Courses',
                                'management': 'Management Team',
                                'programs': 'Programs',
                                'news': 'News & Events',
                                'video-gallery': 'Video Gallery',
                                'virtual-tour': 'Virtual Tour',
                                'moments': 'Moments (Highlights)',
                                'advice': 'Student/Alumni Advice',
                                'fest': 'Dhruva Fest Page',
                                'placement': 'Placement Partners',
                                'placement-page': 'Placement Page',
                                'sports': 'Sports Facilities',
                                'departments': 'Departments',
                                'institution': 'Institution',
                                'infrastructure': 'Infrastructure',
                                'sustainability': 'Sustainability',
                                'sdgs': 'SDG Goals & Images Management',
                                'community-outreach': 'Community Outreach',
                                'research-items': 'Research Items',
                                'careers': 'Careers',
                                'life-of-EASA': 'Life of EASA',
                                'clubs-cells': 'Clubs & Cells (NSS, Clubs & Cells)',
                                'milestones': 'Institute Milestones',
                                'leadership': 'Leadership (Hierarchy)',
                                'administration': 'Administration',
                                'governance': 'Governance',
                                'chairperson': 'Chairperson',
                                'secretary': 'Secretary',
                                'correspondent': 'Correspondent',
                                'principal': 'Principal',
                                'deans': 'Deans',
                                'founder': 'Founder',
                                'alumni': 'Alumni Registry',
                                'users': 'User Management'
                            };
                            return titles[activeTab] || 'Gallery';
                        })()}
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
                        <Link
                            to="/admin/syllabus"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                                color: 'white',
                                padding: '0.5rem 1rem',
                                borderRadius: '8px',
                                textDecoration: 'none',
                                fontSize: '0.85rem',
                                fontWeight: '700',
                                boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)'
                            }}
                        >
                            📖 Open Syllabus Admin Portal
                        </Link>
                        <button
                            onClick={() => {
                                localStorage.removeItem('admin_token');
                                localStorage.removeItem('authToken');
                                navigate('/login');
                            }}
                            style={{ background: 'transparent', color: 'var(--text-highlight)', border: '1px solid var(--text-highlight)', padding: '0.5rem 1rem', borderRadius: '8px', cursor: 'pointer', fontWeight: '600' }}
                        >
                            Logout
                        </button>
                    </div>
                </div>

                {/* Modal Overlay */}
                {showModal && (
                    <div style={{
                        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                        background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)',
                        display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000,
                        padding: '1rem', boxSizing: 'border-box'
                    }}>
                        <div style={{
                            background: 'var(--bg-card)', padding: 'clamp(1rem, 3vw, 1.75rem)', borderRadius: '16px',
                            width: '100%', maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto', overflowX: 'hidden',
                            boxSizing: 'border-box',
                            border: '1px solid var(--glass-border)', boxShadow: '0 20px 50px rgba(0,0,0,0.5)'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
                                <h2 style={{ margin: 0 }}>
                                    {activeTab === 'clubs-cells'
                                        ? (clubCellModalMode === 'event' && selectedClubCell
                                            ? `${editingClubCellEvent ? 'Edit' : 'Add'} Event — ${selectedClubCell.name}`
                                            : `${editingItem ? 'Edit' : 'Add New'} Club / Cell`)
                                        : (editingItem ? `Edit ${activeTab === 'news' ? 'News / Event' : activeTab}` : `Add New ${activeTab === 'news' ? 'News / Event' : activeTab}`)}
                                </h2>
                                <button onClick={closeModal} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer', flexShrink: 0 }}>&times;</button>
                            </div>

                            {activeTab === 'hero' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, heroForm, setHeroForm, '/api/hero-slides', setHeroSlides, { image: '', mobileImage: '', title: '', subtitle: '', titleColor: '#ffffff', subtitleColor: '#ffffff', buttonBgColor: '#1B2A6B', buttonTextColor: '#ffffff' })} style={{ display: 'grid', gap: '1rem' }}>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Desktop Background Image</label>
                                        <ImageUpload value={heroForm.image} onUpload={(url) => setHeroForm({ ...heroForm, image: url })} />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Mobile Background Image (Optional)</label>
                                        <ImageUpload value={heroForm.mobileImage || ''} onUpload={(url) => setHeroForm({ ...heroForm, mobileImage: url })} />
                                    </div>
                                    {renderInput('Title', 'title', heroForm.title, e => setHeroForm({ ...heroForm, title: e.target.value }))}
                                    {renderInput('Subtitle', 'subtitle', heroForm.subtitle, e => setHeroForm({ ...heroForm, subtitle: e.target.value }))}

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Title Text Color', 'titleColor', heroForm.titleColor || '#ffffff', e => setHeroForm({ ...heroForm, titleColor: e.target.value }), 'color')}
                                        {renderInput('Subtitle Text Color', 'subtitleColor', heroForm.subtitleColor || '#ffffff', e => setHeroForm({ ...heroForm, subtitleColor: e.target.value }), 'color')}
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Button Background Color', 'buttonBgColor', heroForm.buttonBgColor || '#1B2A6B', e => setHeroForm({ ...heroForm, buttonBgColor: e.target.value }), 'color')}
                                        {renderInput('Button Text Color', 'buttonTextColor', heroForm.buttonTextColor || '#ffffff', e => setHeroForm({ ...heroForm, buttonTextColor: e.target.value }), 'color')}
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}



                            {activeTab === 'ticker-alerts' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, tickerForm, setTickerForm, '/api/ticker-alerts', setTickerAlerts, { message: '', link: '#', type: 'info', isActive: true })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Alert Message', 'message', tickerForm.message, e => setTickerForm({ ...tickerForm, message: e.target.value }))}
                                    {renderInput('Link (Optional)', 'link', tickerForm.link, e => setTickerForm({ ...tickerForm, link: e.target.value }))}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Type</label>
                                        <select
                                            className="custom-select"
                                            value={tickerForm.type}
                                            onChange={e => setTickerForm({ ...tickerForm, type: e.target.value })}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="info">Info (Blue)</option>
                                            <option value="warning">Warning (Yellow)</option>
                                            <option value="danger">Urgent (Red)</option>
                                        </select>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                                            <input
                                                type="checkbox"
                                                id="isActiveTicker"
                                                checked={tickerForm.isActive}
                                                onChange={e => setTickerForm({ ...tickerForm, isActive: e.target.checked })}
                                                style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: '#667eea' }}
                                            />
                                            <label htmlFor="isActiveTicker" style={{ color: 'var(--text-main)', cursor: 'pointer' }}>Active</label>
                                        </div>
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'about' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, facultyStatForm, setFacultyStatForm, '/api/faculty-stats', setFacultyStats, { value: '', label: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Value (e.g., 20:1)', 'value', facultyStatForm.value, e => setFacultyStatForm({ ...facultyStatForm, value: e.target.value }))}
                                    {renderInput('Label (e.g., Student Ratio)', 'label', facultyStatForm.label, e => setFacultyStatForm({ ...facultyStatForm, label: e.target.value }))}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'programs' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, programForm, setProgramForm, '/api/programs', setPrograms, { title: '', subtitle: '', description: '', image: '', color: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Program Title', 'title', programForm.title, e => setProgramForm({ ...programForm, title: e.target.value }))}
                                    {renderInput('Subtitle', 'subtitle', programForm.subtitle, e => setProgramForm({ ...programForm, subtitle: e.target.value }))}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Program Image</label>
                                        <ImageUpload value={programForm.image} onUpload={(url) => setProgramForm({ ...programForm, image: url })} />
                                    </div>
                                    {renderInput('Gradient Color Class (e.g., from-blue-500 to-cyan-500)', 'color', programForm.color, e => setProgramForm({ ...programForm, color: e.target.value }))}
                                    {renderInput('Description', 'description', programForm.description, e => setProgramForm({ ...programForm, description: e.target.value }), 'text')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'news' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, newsForm, setNewsForm, '/api/news-events', setNewsEvents, { image: '', title: '', date: '', time: '', venue: '', category: 'News', desc: '', content: '', pdf_url: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Announcement Title *', 'title', newsForm.title, e => setNewsForm({ ...newsForm, title: e.target.value }), 'text', true, 'e.g. National Level AI Hackathon 2026')}
                                    
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Date *', 'date', newsForm.date, e => setNewsForm({ ...newsForm, date: e.target.value }), 'date', true)}
                                        {renderInput('Time (Optional)', 'time', newsForm.time, e => setNewsForm({ ...newsForm, time: e.target.value }), 'text', false, 'e.g. 09:30 AM')}
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category <span style={{ color: 'red' }}>*</span></label>
                                            <select
                                                className="custom-select"
                                                value={newsForm.category || 'News'}
                                                onChange={e => setNewsForm({ ...newsForm, category: e.target.value })}
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', outline: 'none' }}
                                                required
                                            >
                                                <option value="News">News (Campus Updates & Highlights)</option>
                                                <option value="Circular">Circular (Academic & Exam Notices)</option>
                                                <option value="Event">Event (Fests, Hackathons & Workshops)</option>
                                                <option value="Placement">Placement (Recruitment Drives & Stats)</option>
                                            </select>
                                        </div>

                                        {renderInput('Venue / Location (Optional)', 'venue', newsForm.venue, e => setNewsForm({ ...newsForm, venue: e.target.value }), 'text', false, 'e.g. EASA Tech Park / Auditorium')}
                                    </div>

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Event / News Image (Optional)</label>
                                        <ImageUpload value={newsForm.image} onUpload={(url) => setNewsForm({ ...newsForm, image: url })} />
                                    </div>

                                    {renderInput('Short Summary (For Ticker & Cards) *', 'desc', newsForm.desc, e => setNewsForm({ ...newsForm, desc: e.target.value }), 'text', true, 'Brief summary shown in feed...')}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Full Content / Details (Optional)</label>
                                        <textarea
                                            value={newsForm.content || ''}
                                            onChange={e => setNewsForm({ ...newsForm, content: e.target.value })}
                                            placeholder="Detailed information displayed in popup when clicked..."
                                            rows={3}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', outline: 'none', resize: 'vertical' }}
                                        />
                                    </div>

                                    {renderInput('PDF Document / Attachment URL (Optional)', 'pdf_url', newsForm.pdf_url, e => setNewsForm({ ...newsForm, pdf_url: e.target.value }), 'text', false, 'https://example.com/circular.pdf')}

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>{editingItem ? 'Update News / Event' : 'Add News / Event'}</button>
                                </form>
                            )}

                            {activeTab === 'scholarships' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, scholarshipForm, setScholarshipForm, '/api/scholarships', setScholarships, { name: '', provider: '', amount: '', eligibility: '', deadline: '', link: '', description: '', category: 'Merit' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Scholarship Name', 'name', scholarshipForm.name, e => setScholarshipForm({ ...scholarshipForm, name: e.target.value }))}
                                    {renderInput('Provider', 'provider', scholarshipForm.provider, e => setScholarshipForm({ ...scholarshipForm, provider: e.target.value }))}
                                    {renderInput('Amount / Benefit', 'amount', scholarshipForm.amount, e => setScholarshipForm({ ...scholarshipForm, amount: e.target.value }))}
                                    {renderInput('Eligibility Status', 'eligibility', scholarshipForm.eligibility, e => setScholarshipForm({ ...scholarshipForm, eligibility: e.target.value }))}
                                    {renderInput('Deadline', 'deadline', scholarshipForm.deadline, e => setScholarshipForm({ ...scholarshipForm, deadline: e.target.value }), 'text', false)}
                                    {renderInput('Application Link', 'link', scholarshipForm.link, e => setScholarshipForm({ ...scholarshipForm, link: e.target.value }), 'text', false)}
                                    {renderInput('Description', 'description', scholarshipForm.description, e => setScholarshipForm({ ...scholarshipForm, description: e.target.value }), 'text', false)}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            className="custom-select"
                                            value={scholarshipForm.category}
                                            onChange={e => setScholarshipForm({ ...scholarshipForm, category: e.target.value })}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Merit">Merit</option>
                                            <option value="Sports">Sports</option>
                                            <option value="Government">Government</option>
                                            <option value="Private">Private</option>
                                            <option value="Need-Based">Need-Based</option>
                                            <option value="Research">Research</option>
                                        </select>
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'placement' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, placementForm, setPlacementForm, '/api/placement-partners', setPlacements, { name: '', logo: '', row: 1 })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Company Name', 'name', placementForm.name, e => setPlacementForm({ ...placementForm, name: e.target.value }))}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Row Assignment</label>
                                        <select
                                            value={placementForm.row}
                                            onChange={e => setPlacementForm({ ...placementForm, row: parseInt(e.target.value) })}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', outline: 'none' }}
                                        >
                                            <option value={1}>Row 1 (Top)</option>
                                            <option value={2}>Row 2 (Bottom)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Company Logo</label>
                                        <ImageUpload value={placementForm.logo} onUpload={(url) => setPlacementForm({ ...placementForm, logo: url })} />
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}
                            {activeTab === 'moments' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, momentForm, setMomentForm, '/api/moments', setMoments, { title: '', description: '', image: '', date: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Title', 'title', momentForm.title, e => setMomentForm({ ...momentForm, title: e.target.value }))}
                                    {renderInput('Date', 'date', momentForm.date, e => setMomentForm({ ...momentForm, date: e.target.value }), 'date')}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Image</label>
                                        <ImageUpload value={momentForm.image} onUpload={(url) => setMomentForm({ ...momentForm, image: url })} />
                                    </div>
                                    {renderInput('Description', 'description', momentForm.description, e => setMomentForm({ ...momentForm, description: e.target.value }), 'text')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'advice' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, adviceForm, setAdviceForm, '/api/advice', setAdvice, { name: '', role: '', message: '', image: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Name', 'name', adviceForm.name, e => setAdviceForm({ ...adviceForm, name: e.target.value }))}
                                    {renderInput('Role (e.g. Alumni 2023)', 'role', adviceForm.role, e => setAdviceForm({ ...adviceForm, role: e.target.value }))}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Profile Photo</label>
                                        <ImageUpload value={adviceForm.image} onUpload={(url) => setAdviceForm({ ...adviceForm, image: url })} />
                                    </div>
                                    {renderInput('Message/Advice', 'message', adviceForm.message, e => setAdviceForm({ ...adviceForm, message: e.target.value }), 'text')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'sports' && (
                                <form onSubmit={(e) => {
                                    e.preventDefault();
                                    const rawGallery = JSON.parse(sportForm.gallery || '[]');
                                    const galleryArray = rawGallery.map(item => item.url || item);
                                    const payload = { ...sportForm, gallery: galleryArray };

                                    const endpoint = '/api/sports';
                                    const setter = setSports;
                                    const resetForm = { name: '', type: 'Outdoor', count: '', image: '', description: '', gallery: '[]' };

                                    // Manually calling handleGenericSubmit's internal logic because handleGenericSubmit stringifies 'form' directly
                                    // But here 'sportForm' has gallery as string, we need to send array.
                                    // Actually, simplest is to use handleGenericSubmit but temporarily set sportForm to payload? No, state update async.

                                    // Custom submit execution:
                                    const submit = async () => {
                                        try {
                                            const url = editingItem
                                                ? (`${API_BASE_URL}${endpoint}/${editingItem._id}`)
                                                : (`${API_BASE_URL}${endpoint}`);
                                            const method = editingItem ? 'PUT' : 'POST';

                                            const res = await fetch(url, {
                                                method,
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify(payload)
                                            });

                                            if (res.ok) {
                                                const savedItem = await res.json();
                                                if (editingItem) {
                                                    setter(prev => prev.map(item => item._id === editingItem._id ? savedItem : item));
                                                } else {
                                                    setter(prev => [...prev, savedItem]);
                                                }
                                                setEditingItem(null);
                                                setSportForm(resetForm);
                                                setShowModal(false);
                                            } else {
                                                alert('Failed to save');
                                            }
                                        } catch (err) {
                                            console.error(err);
                                            alert('Error saving item');
                                        }
                                    };
                                    submit();

                                }} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Sport Name', 'name', sportForm.name, e => setSportForm({ ...sportForm, name: e.target.value }))}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Type</label>
                                        <select
                                            value={sportForm.type}
                                            onChange={(e) => setSportForm({ ...sportForm, type: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Outdoor">Outdoor</option>
                                            <option value="Indoor">Indoor</option>
                                        </select>
                                    </div>

                                    {renderInput('Count / Detail', 'count', sportForm.count, e => setSportForm({ ...sportForm, count: e.target.value }))}
                                    {renderInput('Description', 'description', sportForm.description, e => setSportForm({ ...sportForm, description: e.target.value }), 'text')}

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Thumbnail Image</label>
                                        <ImageUpload value={sportForm.image} onUpload={(url) => setSportForm({ ...sportForm, image: url })} />
                                    </div>

                                    <DynamicJsonBuilder
                                        label="Gallery Photos"
                                        value={sportForm.gallery}
                                        onChange={(val) => setSportForm({ ...sportForm, gallery: val })}
                                        fields={[
                                            { key: 'url', label: 'Photo URL', type: 'image' }
                                        ]}
                                    />

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'sdgs' && (
                                <form onSubmit={handleSdgSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Goal Number / ID (e.g. SDG 01)', 'goalNumber', sdgForm.goalNumber, e => setSdgForm({ ...sdgForm, goalNumber: e.target.value }))}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                            <select
                                                value={sdgForm.category}
                                                onChange={e => setSdgForm({ ...sdgForm, category: e.target.value })}
                                                className="custom-select"
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                            >
                                                <option value="goal">UN SDG Goal (1-17)</option>
                                                <option value="initiative">Campus Eco Initiative / Gallery</option>
                                            </select>
                                        </div>
                                    </div>

                                    {renderInput('Title', 'title', sdgForm.title, e => setSdgForm({ ...sdgForm, title: e.target.value }))}
                                    {renderInput('Subtitle / Focus Area', 'subTitle', sdgForm.subTitle, e => setSdgForm({ ...sdgForm, subTitle: e.target.value }))}

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Theme Color', 'color', sdgForm.color, e => setSdgForm({ ...sdgForm, color: e.target.value }), 'color')}
                                        {renderInput('Display Order (e.g. 1, 2, ...)', 'order', sdgForm.order, e => setSdgForm({ ...sdgForm, order: e.target.value }), 'number')}
                                    </div>

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            SDG Photo / Image <span style={{ color: '#FCCA26' }}>*</span> (Displayed on card front face)
                                        </label>
                                        <ImageUpload
                                            value={sdgForm.image}
                                            onUpload={(url) => setSdgForm({ ...sdgForm, image: url })}
                                            placeholder="Upload or Change SDG Image"
                                        />
                                    </div>

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            Official UN SDG Icon / Logo (Displayed on 3D flip card back face & corner badge)
                                        </label>
                                        <ImageUpload
                                            value={sdgForm.icon}
                                            onUpload={(url) => setSdgForm({ ...sdgForm, icon: url })}
                                            placeholder="Upload Official UN SDG Icon / Logo"
                                        />
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.8rem' }}>
                                        {renderInput('Policies Count', 'policies', sdgForm.policies, e => setSdgForm({ ...sdgForm, policies: e.target.value }), 'number')}
                                        {renderInput('Media Coverage', 'mediaCoverage', sdgForm.mediaCoverage, e => setSdgForm({ ...sdgForm, mediaCoverage: e.target.value }), 'number')}
                                        {renderInput('Events Count', 'events', sdgForm.events, e => setSdgForm({ ...sdgForm, events: e.target.value }), 'number')}
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Impact Metric Value (e.g. 100%, 200 kWp, ₹3.5 Cr+)', 'metricValue', sdgForm.metricValue, e => setSdgForm({ ...sdgForm, metricValue: e.target.value }))}
                                        {renderInput('Impact Metric Label (e.g. Clean Solar Grid)', 'metricLabel', sdgForm.metricLabel, e => setSdgForm({ ...sdgForm, metricLabel: e.target.value }))}
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Main Description</label>
                                        <textarea
                                            value={sdgForm.description}
                                            onChange={e => setSdgForm({ ...sdgForm, description: e.target.value })}
                                            rows={3}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', resize: 'vertical' }}
                                        />
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Key Initiatives (One initiative per line)</label>
                                        <textarea
                                            value={sdgForm.initiatives}
                                            onChange={e => setSdgForm({ ...sdgForm, initiatives: e.target.value })}
                                            rows={3}
                                            placeholder={"Initiative item 1\nInitiative item 2\nInitiative item 3"}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', resize: 'vertical' }}
                                        />
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
                                        {editingItem ? '💾 Update SDG Goal & Image' : '➕ Create SDG Goal'}
                                    </button>
                                </form>
                            )}



                            {activeTab === 'gallery' && (
                                <form onSubmit={handleGalleryEventSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Department (Optional)</label>
                                        <select
                                            value={galleryEventForm.department || ''}
                                            onChange={e => setGalleryEventForm({ ...galleryEventForm, department: e.target.value })}
                                            className="custom-select"
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="">General / Campus Gallery (All)</option>
                                            {staticDepartments.map(dept => (
                                                <option key={dept.slug} value={dept.slug}>{dept.name}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            Upload Photo(s) <span style={{ color: '#FCCA26' }}>*</span>
                                        </label>
                                        <ImageUpload
                                            multiple
                                            placeholder="Drag & Drop or Click to Upload Photo(s) (Single or Multiple)"
                                            value=""
                                            onMultiUpload={(urls) => {
                                                setGalleryEventForm(prev => {
                                                    const nextPhotos = mergeUploadedUrlsToGallery(prev.photos, urls, prev.eventName || '');
                                                    return {
                                                        ...prev,
                                                        image: prev.image || nextPhotos[0]?.src || '',
                                                        photos: JSON.stringify(nextPhotos, null, 2)
                                                    };
                                                });
                                            }}
                                        />
                                        {(() => {
                                            const stagedPhotos = parseGalleryPhotos(galleryEventForm.photos, galleryEventForm.image);
                                            if (stagedPhotos.length === 0) return null;
                                            return (
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '0.65rem', marginTop: '0.75rem' }}>
                                                    {stagedPhotos.map((p, idx) => (
                                                        <div key={idx} style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--glass-border)', background: 'var(--bg-section)' }}>
                                                            <img src={p.src} alt={p.caption || `Photo ${idx + 1}`} style={{ width: '100%', height: '84px', objectFit: 'cover', display: 'block' }} />
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const remaining = stagedPhotos.filter((_, i) => i !== idx);
                                                                    setGalleryEventForm(prev => ({
                                                                        ...prev,
                                                                        image: remaining[0]?.src || '',
                                                                        photos: JSON.stringify(remaining, null, 2)
                                                                    }));
                                                                }}
                                                                style={{ position: 'absolute', top: '4px', right: '4px', width: '22px', height: '22px', borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: 'white', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                                title="Remove photo"
                                                            >×</button>
                                                        </div>
                                                    ))}
                                                </div>
                                            );
                                        })()}
                                    </div>

                                    {renderInput('Title / Event Name (Optional)', 'eventName', galleryEventForm.eventName, e => setGalleryEventForm({ ...galleryEventForm, eventName: e.target.value }), 'text', false)}
                                    {renderInput('Date (Optional)', 'date', galleryEventForm.date, e => setGalleryEventForm({ ...galleryEventForm, date: e.target.value }), 'date', false)}

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>{editingItem ? 'Update Photo(s)' : 'Save Gallery Photo(s)'}</button>
                                </form>
                            )}

                            {activeTab === 'video-gallery' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, videoForm, setVideoForm, '/api/video-gallery', setVideos, { title: '', url: '', category: 'General' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Video Title', 'title', videoForm.title, e => setVideoForm({ ...videoForm, title: e.target.value }))}
                                    {renderInput('Embed URL (YouTube)', 'url', videoForm.url, e => setVideoForm({ ...videoForm, url: e.target.value }))}
                                    {renderInput('Category', 'category', videoForm.category, e => setVideoForm({ ...videoForm, category: e.target.value }))}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'beliefs' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, beliefForm, setBeliefForm, '/api/core-beliefs', setCoreBeliefs, { icon: 'FaStar', title: '', description: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Icon Name (e.g., FaHandHoldingHeart, FaLightbulb, FaUsers)</label>
                                        <select
                                            value={beliefForm.icon}
                                            onChange={(e) => setBeliefForm({ ...beliefForm, icon: e.target.value })}
                                            className="custom-select"
                                            style={{ width: '100%', padding: '0.8rem', marginTop: '0.4rem', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', borderRadius: '8px' }}
                                        >
                                            <option value="FaHandHoldingHeart">FaHandHoldingHeart (Integrity)</option>
                                            <option value="FaLightbulb">FaLightbulb (Innovation)</option>
                                            <option value="FaUsers">FaUsers (Collaboration)</option>
                                            <option value="FaBalanceScale">FaBalanceScale (Excellence)</option>
                                            <option value="FaGlobeAsia">FaGlobeAsia (Social)</option>
                                            <option value="FaStar">FaStar (Generic)</option>
                                            <option value="FaGraduationCap">FaGraduationCap (Education)</option>
                                            <option value="FaChalkboardTeacher">FaChalkboardTeacher (Teaching)</option>
                                            <option value="FaLaptopCode">FaLaptopCode (Tech)</option>
                                        </select>
                                    </div>
                                    {renderInput('Title', 'title', beliefForm.title, e => setBeliefForm({ ...beliefForm, title: e.target.value }))}
                                    {renderInput('Description', 'description', beliefForm.description, e => setBeliefForm({ ...beliefForm, description: e.target.value }), 'text')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {/* UG & PG Forms Removed */}

                            {activeTab === 'research-courses' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, ugCourseForm, setUgCourseForm, '/api/ug-courses', setResearchCourses, { title: '', description: '', duration: '', eligibility: '', image: '', fees: '', category: 'Research' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Course Title', 'title', ugCourseForm.title, e => setUgCourseForm({ ...ugCourseForm, title: e.target.value }))}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            value={ugCourseForm.category || 'Research'}
                                            onChange={(e) => setUgCourseForm({ ...ugCourseForm, category: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="UG">Undergraduate (UG)</option>
                                            <option value="PG">Postgraduate (PG)</option>
                                            <option value="Research">Research (Ph.D)</option>
                                        </select>
                                    </div>
                                    {renderInput('Duration', 'duration', ugCourseForm.duration, e => setUgCourseForm({ ...ugCourseForm, duration: e.target.value }))}
                                    {renderInput('Eligibility', 'eligibility', ugCourseForm.eligibility, e => setUgCourseForm({ ...ugCourseForm, eligibility: e.target.value }))}
                                    {renderInput('Fees', 'fees', ugCourseForm.fees, e => setUgCourseForm({ ...ugCourseForm, fees: e.target.value }))}
                                    {renderInput('Description', 'description', ugCourseForm.description, e => setUgCourseForm({ ...ugCourseForm, description: e.target.value }))}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Course Image</label>
                                        <ImageUpload value={ugCourseForm.image} onUpload={(url) => setUgCourseForm({ ...ugCourseForm, image: url })} />
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'resources' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, resourceForm, setResourceForm, '/api/resources', setResources, { title: '', category: 'Digital Library', description: '', fileUrl: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Title', 'title', resourceForm.title, e => setResourceForm({ ...resourceForm, title: e.target.value }))}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            value={resourceForm.category}
                                            onChange={(e) => setResourceForm({ ...resourceForm, category: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Digital Library">Digital Library</option>
                                            <option value="Regulations">Regulations</option>
                                            <option value="Syllabus & Curriculum">Syllabus & Curriculum</option>
                                            <option value="Statutory Bodies">Statutory Bodies</option>
                                            <option value="Forms">Forms</option>
                                            <option value="Academic Calendar">Academic Calendar</option>
                                            <option value="Faculty Handbook">Faculty Handbook</option>
                                            <option value="Student Handbook">Student Handbook</option>
                                        </select>
                                    </div>
                                    {renderInput('Description', 'description', resourceForm.description, e => setResourceForm({ ...resourceForm, description: e.target.value }))}

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Upload File (PDF/Image)</label>
                                        <ImageUpload
                                            value={resourceForm.fileUrl}
                                            onUpload={(url) => setResourceForm({ ...resourceForm, fileUrl: url })}
                                            accept="application/pdf,image/*"
                                            placeholder="Click to Upload PDF or Image"
                                        />
                                    </div>
                                    {renderInput('Or File URL / External Link', 'fileUrl', resourceForm.fileUrl, e => setResourceForm({ ...resourceForm, fileUrl: e.target.value }), 'text', false)}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'pages' && (
                                <form onSubmit={handlePageSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Page Title', 'title', pageForm.title, e => setPageForm({ ...pageForm, title: e.target.value, slug: e.target.value.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '') }))}
                                    {renderInput('Slug (URL Path)', 'slug', pageForm.slug, e => setPageForm({ ...pageForm, slug: e.target.value }))}
                                    {renderInput('Subtitle', 'subtitle', pageForm.subtitle, e => setPageForm({ ...pageForm, subtitle: e.target.value }))}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Hero Image</label>
                                        <ImageUpload value={pageForm.heroImage} onUpload={(url) => setPageForm({ ...pageForm, heroImage: url })} />
                                    </div>
                                    <div>
                                        <HtmlContentBuilder
                                            label="Content (Main Body)"
                                            value={pageForm.content}
                                            onChange={(val) => setPageForm({ ...pageForm, content: val })}
                                        />
                                    </div>
                                    <DynamicJsonBuilder
                                        label="Content Sections"
                                        value={pageForm.sections}
                                        onChange={(val) => setPageForm({ ...pageForm, sections: val })}
                                        fields={[
                                            { key: 'heading', label: 'Heading' },
                                            { key: 'body', label: 'Body Text' },
                                            { key: 'image', label: 'Image URL' }
                                        ]}
                                    />
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'research-items' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, researchForm, setResearchForm, '/api/research-items', setResearchItems, { title: '', category: 'department-research', type: '', description: '', author: '', department: '', year: new Date().getFullYear().toString(), link: '', image: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Title', 'title', researchForm.title, e => setResearchForm({ ...researchForm, title: e.target.value }))}

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            value={researchForm.category}
                                            onChange={(e) => setResearchForm({ ...researchForm, category: e.target.value })}
                                            className="custom-select"
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', marginTop: '0.4rem' }}
                                        >
                                            <option value="department-research">Department Research</option>
                                            <option value="student-research">Student Research</option>
                                            <option value="faculty-research">Faculty Research</option>
                                            <option value="industrial-research">Industrial Research</option>
                                            <option value="ipr-cell">IPR Cell</option>
                                            <option value="rd-projects">R&D Projects</option>
                                            <option value="patents">Patents</option>
                                        </select>
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Type (e.g. Project, Paper)', 'type', researchForm.type, e => setResearchForm({ ...researchForm, type: e.target.value }))}
                                        {renderInput('Year', 'year', researchForm.year, e => setResearchForm({ ...researchForm, year: e.target.value }))}
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                        {renderInput('Author / Investigator', 'author', researchForm.author, e => setResearchForm({ ...researchForm, author: e.target.value }))}
                                        {renderInput('Department (e.g. CSE)', 'department', researchForm.department, e => setResearchForm({ ...researchForm, department: e.target.value }))}
                                    </div>

                                    {renderInput('External Link', 'link', researchForm.link, e => setResearchForm({ ...researchForm, link: e.target.value }), 'text', false)}

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                        <textarea
                                            value={researchForm.description}
                                            onChange={e => setResearchForm({ ...researchForm, description: e.target.value })}
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px', marginTop: '0.4rem' }}
                                        />
                                    </div>

                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Cover Image</label>
                                        <ImageUpload value={researchForm.image} onUpload={(url) => setResearchForm({ ...researchForm, image: url })} />
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {['leadership', 'administration', 'governance', 'chairperson', 'secretary', 'correspondent', 'principal', 'deans', 'founder', 'management'].includes(activeTab) && (
                                <form onSubmit={(e) => handleGenericSubmit(e, mgmtForm, setMgmtForm, '/api/management-team', setManagementMembers, { name: '', designation: '', image_url: '', message: '', category: 'management', social: { facebook: '', instagram: '', x: '' } })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Name', 'name', mgmtForm.name, e => setMgmtForm({ ...mgmtForm, name: e.target.value }))}
                                    {renderInput('Designation', 'designation', mgmtForm.designation, e => setMgmtForm({ ...mgmtForm, designation: e.target.value }))}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            value={mgmtForm.category}
                                            onChange={(e) => setMgmtForm({ ...mgmtForm, category: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="management">Management / Leadership</option>
                                            <option value="governance">Governance</option>
                                            <option value="administration">Administration</option>
                                            <option value="dean">Deans</option>
                                            <option value="chairperson">Chairperson</option>
                                            <option value="secretary">Secretary</option>
                                            <option value="correspondent">Correspondent</option>
                                            <option value="principal">Principal</option>
                                            <option value="founder">Founder</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Photo</label>
                                        <ImageUpload value={mgmtForm.image_url} onUpload={(url) => setMgmtForm({ ...mgmtForm, image_url: url })} />
                                    </div>
                                    {renderInput('Message', 'message', mgmtForm.message, e => setMgmtForm({ ...mgmtForm, message: e.target.value }), 'text')}

                                    <h3 style={{ fontSize: '1rem', marginTop: '0.5rem' }}>Social Links</h3>
                                    {renderInput('Facebook URL', 'facebook', mgmtForm.social?.facebook || '', e => setMgmtForm({ ...mgmtForm, social: { ...mgmtForm.social, facebook: e.target.value } }), 'text', false)}
                                    {renderInput('Instagram URL', 'instagram', mgmtForm.social?.instagram || '', e => setMgmtForm({ ...mgmtForm, social: { ...mgmtForm.social, instagram: e.target.value } }), 'text', false)}
                                    {renderInput('X (Twitter) URL', 'x', mgmtForm.social?.x || '', e => setMgmtForm({ ...mgmtForm, social: { ...mgmtForm.social, x: e.target.value } }), 'text', false)}

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'departments' && (
                                <>
                                    {deptTab === 'faculty' && (
                                        <form onSubmit={handleFacultySubmit} style={{ display: 'grid', gap: '1rem' }}>
                                            {renderInput('Name', 'name', facultyForm.name, e => setFacultyForm({ ...facultyForm, name: e.target.value }))}
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Designation</label>
                                                <select
                                                    required
                                                    value={facultyForm.designation}
                                                    onChange={(e) => setFacultyForm({ ...facultyForm, designation: e.target.value })}
                                                    className="custom-select"
                                                    style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                >
                                                    <option value="">Select Designation</option>
                                                    <option value="Professor">Professor</option>
                                                    <option value="Associate Professor">Associate Professor</option>
                                                    <option value="Assistant Professor">Assistant Professor</option>
                                                    <option value="HOD">HOD</option>
                                                    <option value="Lab Instructor">Lab Instructor</option>
                                                    <option value="Lab Assistant">Lab Assistant</option>
                                                </select>
                                            </div>
                                            {renderInput('Display Order', 'order', facultyForm.order, e => setFacultyForm({ ...facultyForm, order: e.target.value }), 'number')}
                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update Faculty' : 'Add Faculty'}</button>
                                        </form>
                                    )}

                                    {deptTab === 'gallery' && (
                                        <form onSubmit={handleDeptGallerySubmit} style={{ display: 'grid', gap: '1rem' }}>
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                                    Upload Department Gallery Photo(s) <span style={{ color: '#FCCA26' }}>*</span>
                                                </label>
                                                <ImageUpload
                                                    multiple
                                                    placeholder="Drag & Drop or Click to Upload Department Photo(s)"
                                                    value=""
                                                    onMultiUpload={(urls) => {
                                                        setGalleryEventForm(prev => {
                                                            const nextPhotos = mergeUploadedUrlsToGallery(prev.photos, urls, prev.eventName || '');
                                                            return {
                                                                ...prev,
                                                                image: prev.image || nextPhotos[0]?.src || '',
                                                                photos: JSON.stringify(nextPhotos, null, 2)
                                                            };
                                                        });
                                                    }}
                                                />
                                                {(() => {
                                                    const stagedPhotos = parseGalleryPhotos(galleryEventForm.photos, galleryEventForm.image);
                                                    if (stagedPhotos.length === 0) return null;
                                                    return (
                                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.65rem', marginTop: '0.75rem' }}>
                                                            {stagedPhotos.map((p, idx) => (
                                                                <div key={idx} style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', display: 'flex', flexDirection: 'column' }}>
                                                                    <img src={p.src} alt={p.caption || `Photo ${idx + 1}`} style={{ width: '100%', height: '84px', objectFit: 'cover', display: 'block' }} />
                                                                    <input
                                                                        type="text"
                                                                        placeholder="Caption..."
                                                                        value={p.caption || ''}
                                                                        onChange={(e) => {
                                                                            const updated = stagedPhotos.map((item, i) => i === idx ? { ...item, caption: e.target.value } : item);
                                                                            setGalleryEventForm(prev => ({ ...prev, photos: JSON.stringify(updated, null, 2) }));
                                                                        }}
                                                                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.35rem 0.45rem', fontSize: '0.75rem', border: 'none', borderTop: '1px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)' }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            const remaining = stagedPhotos.filter((_, i) => i !== idx);
                                                                            setGalleryEventForm(prev => ({
                                                                                ...prev,
                                                                                image: remaining[0]?.src || '',
                                                                                photos: JSON.stringify(remaining, null, 2)
                                                                            }));
                                                                        }}
                                                                        style={{ position: 'absolute', top: '4px', right: '4px', width: '22px', height: '22px', borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: 'white', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                                        title="Remove photo"
                                                                    >×</button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            {renderInput('Photo / Album Title (Optional)', 'eventName', galleryEventForm.eventName, e => setGalleryEventForm({ ...galleryEventForm, eventName: e.target.value }), 'text', false)}
                                            {renderInput('Date (Optional)', 'date', galleryEventForm.date, e => setGalleryEventForm({ ...galleryEventForm, date: e.target.value }), 'date', false)}

                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
                                                {editingItem ? 'Update Photo(s)' : 'Upload Photo(s) to Gallery'}
                                            </button>
                                        </form>
                                    )}

                                    {deptTab === 'events' && (
                                        <form onSubmit={(e) => handleGenericSubmit(e, newsForm, setNewsForm, '/api/news-events', setDeptEvents, { image: '', title: '', date: '', category: selectedDepartment?.slug, desc: '', pdf_url: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Event Image</label>
                                                <ImageUpload value={newsForm.image} onUpload={(url) => setNewsForm({ ...newsForm, image: url })} />
                                            </div>
                                            {renderInput('Event Title', 'title', newsForm.title, e => setNewsForm({ ...newsForm, title: e.target.value }))}
                                            {renderInput('Date', 'date', newsForm.date, e => setNewsForm({ ...newsForm, date: e.target.value }), 'date')}
                                            {renderInput('Description', 'desc', newsForm.desc, e => setNewsForm({ ...newsForm, desc: e.target.value }), 'text')}
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Brochure PDF (Optional)</label>
                                                <ImageUpload value={newsForm.pdf_url} onUpload={(url) => setNewsForm({ ...newsForm, pdf_url: url })} accept="application/pdf" placeholder="Upload PDF" />
                                            </div>
                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update Event' : 'Add Event'}</button>
                                        </form>
                                    )}

                                    {deptTab === 'labs' && (
                                        <form onSubmit={(e) => handleGenericSubmit(e, { ...deptLabForm, department: selectedDepartment?.slug || '' }, setDeptLabForm, '/api/department-labs', setDeptLabs, { name: '', image: '', description: '', equipment: '', order: 0, department: selectedDepartment?.slug })} style={{ display: 'grid', gap: '1rem' }}>
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                                    Laboratory Photo / Image <span style={{ color: '#FCCA26' }}>*</span>
                                                </label>
                                                <ImageUpload value={deptLabForm.image} onUpload={(url) => setDeptLabForm({ ...deptLabForm, image: url })} />
                                            </div>
                                            {renderInput('Laboratory Name', 'name', deptLabForm.name, e => setDeptLabForm({ ...deptLabForm, name: e.target.value }))}
                                            {renderInput('Description / Facilities Overview', 'description', deptLabForm.description, e => setDeptLabForm({ ...deptLabForm, description: e.target.value }), 'textarea')}
                                            {renderInput('Key Equipment (Optional)', 'equipment', deptLabForm.equipment, e => setDeptLabForm({ ...deptLabForm, equipment: e.target.value }), 'text', false)}
                                            {renderInput('Display Order', 'order', deptLabForm.order, e => setDeptLabForm({ ...deptLabForm, order: e.target.value }), 'number')}
                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update Laboratory' : 'Add Laboratory'}</button>
                                        </form>
                                    )}

                                    {deptTab === 'mou' && (
                                        <form onSubmit={handleDeptMouSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                            {renderInput('Industry / Partner Organization Name', 'partner', deptMouForm.partner, e => setDeptMouForm({ ...deptMouForm, partner: e.target.value }))}
                                            {renderInput('Year / Validity Period (e.g. 2025 or 2024 - 2027)', 'year', deptMouForm.year, e => setDeptMouForm({ ...deptMouForm, year: e.target.value }))}
                                            {renderInput('Collaboration Purpose / MoU Scope', 'purpose', deptMouForm.purpose, e => setDeptMouForm({ ...deptMouForm, purpose: e.target.value }), 'textarea')}
                                            {renderInput('Focus Area / Student Benefits (Optional)', 'benefits', deptMouForm.benefits, e => setDeptMouForm({ ...deptMouForm, benefits: e.target.value }), 'text', false)}
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Partner Logo (Optional)</label>
                                                <ImageUpload value={deptMouForm.logo} onUpload={(url) => setDeptMouForm({ ...deptMouForm, logo: url })} />
                                            </div>
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>MoU Document PDF (Optional)</label>
                                                <ImageUpload value={deptMouForm.documentUrl} onUpload={(url) => setDeptMouForm({ ...deptMouForm, documentUrl: url })} accept="application/pdf" placeholder="Upload MoU PDF" />
                                            </div>
                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>
                                                {editingItem ? 'Update Collaboration' : 'Save Industry Collaboration'}
                                            </button>
                                        </form>
                                    )}

                                    {deptTab === 'details' && (
                                        <form onSubmit={handleDepartmentSubmit} style={{ display: 'grid', gap: '1rem', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', width: '100%', minWidth: 0 }}>
                                                {renderInput('Department Name', 'name', deptForm.name, e => setDeptForm({
                                                    ...deptForm,
                                                    name: e.target.value,
                                                    ...(editingItem ? {} : { slug: e.target.value.toLowerCase().replace(/ /g, '-').replace(/[^\w-]+/g, '') })
                                                }))}
                                                {renderInput('Slug', 'slug', deptForm.slug, e => setDeptForm({ ...deptForm, slug: e.target.value }))}
                                            </div>

                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', width: '100%', minWidth: 0 }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Program Type</label>
                                                <select
                                                    value={deptForm.type || 'UG'}
                                                    onChange={e => setDeptForm({ ...deptForm, type: e.target.value })}
                                                    className="custom-select"
                                                    style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                >
                                                    <option value="UG">Undergraduate (UG)</option>
                                                    <option value="PG">Postgraduate (PG)</option>
                                                    <option value="Other">Other</option>
                                                </select>
                                            </div>

                                            <div style={{ width: '100%', minWidth: 0 }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Hero Image</label>
                                                <ImageUpload value={deptForm.heroImage} onUpload={(url) => setDeptForm({ ...deptForm, heroImage: url })} />
                                            </div>

                                            {renderInput('Overview', 'overview', deptForm.overview, e => setDeptForm({ ...deptForm, overview: e.target.value }), 'textarea', false)}

                                            <h3 style={{ marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', color: 'var(--text-highlight)' }}>HOD Details</h3>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', width: '100%', minWidth: 0 }}>
                                                {renderInput('HOD Name', 'hodName', deptForm.hod?.name || '', e => setDeptForm({ ...deptForm, hod: { ...(deptForm.hod || {}), name: e.target.value } }), 'text', false)}
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', width: '100%', minWidth: 0 }}>
                                                    <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Designation</label>
                                                    <select
                                                        value={deptForm.hod?.designation || ''}
                                                        onChange={e => setDeptForm({ ...deptForm, hod: { ...(deptForm.hod || {}), designation: e.target.value } })}
                                                        className="custom-select"
                                                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                    >
                                                        <option value="">Select Designation</option>
                                                        <option value="Professor">Professor</option>
                                                        <option value="Associate Professor">Associate Professor</option>
                                                        <option value="Assistant Professor">Assistant Professor</option>
                                                        <option value="HOD">HOD</option>
                                                        <option value="Director">Director</option>
                                                        <option value="Dean">Dean</option>
                                                    </select>
                                                </div>
                                            </div>
                                            <div style={{ width: '100%', minWidth: 0 }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>HOD Image</label>
                                                <ImageUpload value={deptForm.hod?.image || ''} onUpload={(url) => setDeptForm({ ...deptForm, hod: { ...(deptForm.hod || {}), image: url } })} />
                                            </div>
                                            {renderInput('HOD Message', 'hodMessage', deptForm.hod?.message || '', e => setDeptForm({ ...deptForm, hod: { ...(deptForm.hod || {}), message: e.target.value } }), 'textarea', false)}

                                            <h3 style={{ marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', color: 'var(--text-highlight)' }}>Stats</h3>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', width: '100%', minWidth: 0 }}>
                                                {renderInput('Student Count', 'studentCount', deptForm.studentCount, e => setDeptForm({ ...deptForm, studentCount: e.target.value }), 'text', false)}
                                                {renderInput('Faculty Count', 'facultyCount', deptForm.facultyCount, e => setDeptForm({ ...deptForm, facultyCount: e.target.value }), 'text', false)}
                                                {renderInput('Lab Count', 'labCount', deptForm.labCount, e => setDeptForm({ ...deptForm, labCount: e.target.value }), 'text', false)}
                                            </div>

                                            <h3 style={{ marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', color: 'var(--text-highlight)' }}>Academic Details</h3>
                                            {renderInput('Vision', 'vision', deptForm.vision, e => setDeptForm({ ...deptForm, vision: e.target.value }), 'textarea', false)}
                                            {renderInput('Mission (One per line)', 'mission', deptForm.mission, e => setDeptForm({ ...deptForm, mission: e.target.value }), 'textarea', false)}
                                            {renderInput('PEO (One per line)', 'peo', deptForm.peo, e => setDeptForm({ ...deptForm, peo: e.target.value }), 'textarea', false)}
                                            {renderInput('PSO (One per line)', 'pso', deptForm.pso, e => setDeptForm({ ...deptForm, pso: e.target.value }), 'textarea', false)}
                                            {renderInput('PO (One per line)', 'po', deptForm.po, e => setDeptForm({ ...deptForm, po: e.target.value }), 'textarea', false)}

                                            <h3 style={{ marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', color: 'var(--text-highlight)' }}>Department Gallery & Photos</h3>
                                            <div style={{ width: '100%', minWidth: 0, display: 'grid', gap: '0.8rem' }}>
                                                <ImageUpload
                                                    multiple
                                                    value=""
                                                    placeholder="Drag & Drop or Click to Upload Department Gallery Photo(s)"
                                                    onMultiUpload={(urls) => {
                                                        setDeptForm(prev => ({
                                                            ...prev,
                                                            gallery: mergeUploadedUrlsToGallery(prev.gallery, urls)
                                                        }));
                                                    }}
                                                />
                                                {(() => {
                                                    const deptPhotos = parseGalleryPhotos(deptForm.gallery);
                                                    if (deptPhotos.length === 0) return null;
                                                    return (
                                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '0.75rem' }}>
                                                            {deptPhotos.map((photo, idx) => (
                                                                <div key={idx} style={{ position: 'relative', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', display: 'flex', flexDirection: 'column' }}>
                                                                    <img src={photo.src} alt={photo.caption || `Gallery ${idx + 1}`} style={{ width: '100%', height: '90px', objectFit: 'cover', display: 'block' }} />
                                                                    <input
                                                                        type="text"
                                                                        placeholder="Photo caption..."
                                                                        value={photo.caption || ''}
                                                                        onChange={(e) => {
                                                                            const nextGallery = deptPhotos.map((p, i) => i === idx ? { ...p, caption: e.target.value } : p);
                                                                            setDeptForm(prev => ({ ...prev, gallery: nextGallery }));
                                                                        }}
                                                                        style={{ width: '100%', boxSizing: 'border-box', padding: '0.4rem 0.5rem', fontSize: '0.78rem', border: 'none', borderTop: '1px solid var(--glass-border)', background: 'transparent', color: 'var(--text-main)' }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setDeptForm(prev => ({
                                                                            ...prev,
                                                                            gallery: deptPhotos.filter((_, i) => i !== idx)
                                                                        }))}
                                                                        style={{ position: 'absolute', top: '4px', right: '4px', width: '22px', height: '22px', borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: 'white', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                                        title="Remove photo"
                                                                    >×</button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    );
                                                })()}
                                            </div>

                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                                                <h3 style={{ margin: 0, color: 'var(--text-highlight)' }}>Industry Collaborations (MOUs)</h3>
                                                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                    {(() => {
                                                        const canonicalSlug = resolveCanonicalDepartmentSlug(deptForm.slug || deptForm.name);
                                                        const staticMatch = staticDepartments.find(d => resolveCanonicalDepartmentSlug(d.slug) === canonicalSlug);
                                                        const hasDefaultMous = Array.isArray(staticMatch?.mou) && staticMatch.mou.length > 0;
                                                        if (!hasDefaultMous || (Array.isArray(deptForm.mou) && deptForm.mou.length > 0)) return null;
                                                        return (
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeptForm(prev => ({
                                                                    ...prev,
                                                                    mou: normalizeMouList(staticMatch.mou),
                                                                    mouCustomized: true
                                                                }))}
                                                                style={{ padding: '0.35rem 0.75rem', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'var(--glass-highlight)', color: 'var(--text-main)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600' }}
                                                            >
                                                                Load Default MOUs ({staticMatch.mou.length})
                                                            </button>
                                                        );
                                                    })()}
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeptForm(prev => ({
                                                            ...prev,
                                                            mou: [...(Array.isArray(prev.mou) ? prev.mou : []), { partner: '', year: String(new Date().getFullYear()), purpose: '', benefits: '' }],
                                                            mouCustomized: true
                                                        }))}
                                                        style={{ padding: '0.35rem 0.8rem', borderRadius: '6px', border: 'none', background: 'var(--primary)', color: 'white', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '600' }}
                                                    >
                                                        + Add Collaboration
                                                    </button>
                                                </div>
                                            </div>
                                            {Array.isArray(deptForm.mou) && deptForm.mou.length > 0 ? (
                                                <div style={{ display: 'grid', gap: '0.75rem' }}>
                                                    {deptForm.mou.map((m, idx) => (
                                                        <div key={idx} style={{ padding: '0.85rem', borderRadius: '10px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', display: 'grid', gap: '0.6rem', position: 'relative' }}>
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--secondary)' }}>Collaboration #{idx + 1}</span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setDeptForm(prev => ({
                                                                        ...prev,
                                                                        mou: prev.mou.filter((_, i) => i !== idx),
                                                                        mouCustomized: true
                                                                    }))}
                                                                    style={{ padding: '0.2rem 0.55rem', borderRadius: '4px', border: 'none', background: 'rgba(220,38,38,0.18)', color: '#f87171', cursor: 'pointer', fontSize: '0.75rem', fontWeight: '700' }}
                                                                >Remove</button>
                                                            </div>
                                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                                                                <input
                                                                    type="text"
                                                                    placeholder="Partner Organization Name *"
                                                                    value={m.partner || ''}
                                                                    onChange={e => setDeptForm(prev => ({
                                                                        ...prev,
                                                                        mou: prev.mou.map((item, i) => i === idx ? { ...item, partner: e.target.value } : item),
                                                                        mouCustomized: true
                                                                    }))}
                                                                    style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                                                                />
                                                                <input
                                                                    type="text"
                                                                    placeholder="Year (e.g. 2025)"
                                                                    value={m.year || ''}
                                                                    onChange={e => setDeptForm(prev => ({
                                                                        ...prev,
                                                                        mou: prev.mou.map((item, i) => i === idx ? { ...item, year: e.target.value } : item),
                                                                        mouCustomized: true
                                                                    }))}
                                                                    style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                                                                />
                                                            </div>
                                                            <input
                                                                type="text"
                                                                placeholder="Collaboration Purpose / Scope *"
                                                                value={m.purpose || ''}
                                                                onChange={e => setDeptForm(prev => ({
                                                                    ...prev,
                                                                    mou: prev.mou.map((item, i) => i === idx ? { ...item, purpose: e.target.value } : item),
                                                                    mouCustomized: true
                                                                }))}
                                                                style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                                                            />
                                                            <input
                                                                type="text"
                                                                placeholder="Focus Area / Benefits (Optional)"
                                                                value={m.benefits || ''}
                                                                onChange={e => setDeptForm(prev => ({
                                                                    ...prev,
                                                                    mou: prev.mou.map((item, i) => i === idx ? { ...item, benefits: e.target.value } : item),
                                                                    mouCustomized: true
                                                                }))}
                                                                style={{ padding: '0.6rem', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                                                            />
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                                    No custom collaborations added here yet. Use "+ Add Collaboration" or manage MOUs via the department's "Industry Collaborations" tab.
                                                </div>
                                            )}

                                            <div style={{ width: '100%', minWidth: 0 }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Brochure PDF</label>
                                                <ImageUpload value={deptForm.brochure} onUpload={(url) => setDeptForm({ ...deptForm, brochure: url })} accept="application/pdf" placeholder="Upload Brochure PDF" />
                                            </div>

                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem', width: '100%', boxSizing: 'border-box' }}>{editingItem ? 'Update Department' : 'Create Department'}</button>
                                        </form>
                                    )}
                                </>
                            )}

                            {activeTab === 'careers' && (
                                <form onSubmit={async (e) => {
                                    e.preventDefault();
                                    try {
                                        const payload = {
                                            ...careerForm,
                                            requirements: careerForm.requirements.split('\n').filter(item => item.trim() !== ''),
                                            responsibilities: careerForm.responsibilities.split('\n').filter(item => item.trim() !== '')
                                        };

                                        const url = editingItem
                                            ? `${API_BASE_URL}/api/careers/${editingItem._id}`
                                            : `${API_BASE_URL}/api/careers`;
                                        const method = editingItem ? 'PUT' : 'POST';

                                        const res = await fetch(url, {
                                            method,
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify(payload)
                                        });

                                        if (res.ok) {
                                            const saved = await res.json();
                                            if (editingItem) {
                                                setCareers(prev => prev.map(item => item._id === editingItem._id ? saved : item));
                                            } else {
                                                setCareers(prev => [...prev, saved]);
                                            }
                                            closeModal();
                                            setCareerForm({ title: '', department: '', location: '', type: 'Full-time', description: '', requirements: '', responsibilities: '', salary: '', status: 'Active', closingDate: '' });
                                        } else {
                                            alert('Failed to save career');
                                        }
                                    } catch (err) {
                                        console.error(err);
                                        alert('Error saving career');
                                    }
                                }} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Job Title', 'title', careerForm.title, e => setCareerForm({ ...careerForm, title: e.target.value }))}
                                    {renderInput('Department', 'department', careerForm.department, e => setCareerForm({ ...careerForm, department: e.target.value }))}
                                    {renderInput('Location', 'location', careerForm.location, e => setCareerForm({ ...careerForm, location: e.target.value }))}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Job Type</label>
                                        <select
                                            value={careerForm.type}
                                            onChange={(e) => setCareerForm({ ...careerForm, type: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Full-time">Full-time</option>
                                            <option value="Part-time">Part-time</option>
                                            <option value="Contract">Contract</option>
                                            <option value="Internship">Internship</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                        <textarea
                                            value={careerForm.description}
                                            onChange={e => setCareerForm({ ...careerForm, description: e.target.value })}
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px', marginTop: '0.4rem' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Requirements (One per line)</label>
                                        <textarea
                                            value={careerForm.requirements}
                                            onChange={e => setCareerForm({ ...careerForm, requirements: e.target.value })}
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px', marginTop: '0.4rem' }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Responsibilities (One per line)</label>
                                        <textarea
                                            value={careerForm.responsibilities}
                                            onChange={e => setCareerForm({ ...careerForm, responsibilities: e.target.value })}
                                            style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px', marginTop: '0.4rem' }}
                                        />
                                    </div>

                                    {renderInput('Salary', 'salary', careerForm.salary, e => setCareerForm({ ...careerForm, salary: e.target.value }))}
                                    {renderInput('Closing Date', 'closingDate', careerForm.closingDate, e => setCareerForm({ ...careerForm, closingDate: e.target.value }), 'date', false)}

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Status</label>
                                        <select
                                            value={careerForm.status}
                                            onChange={(e) => setCareerForm({ ...careerForm, status: e.target.value })}
                                            className="custom-select"
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Active">Active</option>
                                            <option value="Closed">Closed</option>
                                        </select>
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}
                            {activeTab === 'life-of-EASA' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, lifeOfEASAForm, setLifeOfEASAForm, '/api/life-at-EASA', setLifeOfEASA, { imageUrl: '', title: '', category: '', description: '' })} style={{ display: 'grid', gap: '1rem' }}>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Image</label>
                                        <ImageUpload value={lifeOfEASAForm.imageUrl} onUpload={(url) => setLifeOfEASAForm({ ...lifeOfEASAForm, imageUrl: url })} />
                                    </div>
                                    {renderInput('Title', 'title', lifeOfEASAForm.title, e => setLifeOfEASAForm({ ...lifeOfEASAForm, title: e.target.value }))}
                                    {renderInput('Category', 'category', lifeOfEASAForm.category, e => setLifeOfEASAForm({ ...lifeOfEASAForm, category: e.target.value }))}
                                    {renderInput('Description', 'description', lifeOfEASAForm.description, e => setLifeOfEASAForm({ ...lifeOfEASAForm, description: e.target.value }), 'text')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}
                            {activeTab === 'milestones' && (
                                <form onSubmit={(e) => handleGenericSubmit(e, milestoneForm, setMilestoneForm, '/api/institute-milestones', setInstituteMilestones, { year: '', title: '', description: '', order: 0 })} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Year', 'year', milestoneForm.year, e => setMilestoneForm({ ...milestoneForm, year: e.target.value }))}
                                    {renderInput('Title', 'title', milestoneForm.title, e => setMilestoneForm({ ...milestoneForm, title: e.target.value }))}
                                    {renderInput('Description', 'description', milestoneForm.description, e => setMilestoneForm({ ...milestoneForm, description: e.target.value }), 'text')}
                                    {renderInput('Order', 'order', milestoneForm.order, e => setMilestoneForm({ ...milestoneForm, order: e.target.value }), 'number')}
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>{editingItem ? 'Update' : 'Add'}</button>
                                </form>
                            )}

                            {activeTab === 'users' && (
                                <form
                                    onSubmit={(e) => handleGenericSubmit(
                                        e,
                                        userForm,
                                        setUserForm,
                                        '/api/users',
                                        setUsers,
                                        { username: '', email: '', name: '', department: '', password: '', role: 'admin', isApproved: true }
                                    )}
                                    style={{ display: 'grid', gap: '1rem' }}
                                >
                                    {renderInput('Username *', 'username', userForm.username || '', e => setUserForm({ ...userForm, username: e.target.value }))}

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Full Name</label>
                                            <input
                                                type="text"
                                                value={userForm.name || ''}
                                                onChange={e => setUserForm({ ...userForm, name: e.target.value })}
                                                placeholder="Optional display name"
                                                style={{
                                                    padding: '0.8rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid var(--glass-border)',
                                                    background: 'var(--bg-section)',
                                                    color: 'var(--text-main)',
                                                    outline: 'none'
                                                }}
                                            />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Email Address</label>
                                            <input
                                                type="email"
                                                value={userForm.email || ''}
                                                onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                                                placeholder="e.g. user@easacollege.com"
                                                style={{
                                                    padding: '0.8rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid var(--glass-border)',
                                                    background: 'var(--bg-section)',
                                                    color: 'var(--text-main)',
                                                    outline: 'none'
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                            {editingItem ? 'New Password (leave blank to keep current)' : 'Password *'}
                                        </label>
                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            <input
                                                type={showUserFormPassword ? 'text' : 'password'}
                                                value={userForm.password || ''}
                                                onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                                                required={!editingItem}
                                                minLength={4}
                                                placeholder={editingItem ? 'Enter new password (min 4 chars)' : 'Enter password (min 4 chars)'}
                                                style={{
                                                    flex: 1,
                                                    padding: '0.8rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid var(--glass-border)',
                                                    background: 'var(--bg-section)',
                                                    color: 'var(--text-main)',
                                                    outline: 'none'
                                                }}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowUserFormPassword(prev => !prev)}
                                                style={{
                                                    padding: '0 0.9rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid var(--glass-border)',
                                                    background: 'var(--bg-section)',
                                                    color: 'var(--text-main)',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                {showUserFormPassword ? 'Hide' : 'Show'}
                                            </button>
                                        </div>
                                    </div>

                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Role</label>
                                            <select
                                                className="custom-select"
                                                value={userForm.role || 'admin'}
                                                onChange={e => setUserForm({ ...userForm, role: e.target.value })}
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                            >
                                                {USER_ROLE_OPTIONS.map(opt => (
                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Department</label>
                                            <select
                                                className="custom-select"
                                                value={userForm.department || ''}
                                                onChange={e => setUserForm({ ...userForm, department: e.target.value })}
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                            >
                                                <option value="">None / General Administration</option>
                                                {staticDepartments.map(d => (
                                                    <option key={d.id} value={d.name}>{d.name}</option>
                                                ))}
                                                {userForm.department && !staticDepartments.some(d => d.name === userForm.department) && (
                                                    <option value={userForm.department}>{userForm.department}</option>
                                                )}
                                            </select>
                                        </div>
                                    </div>

                                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.9rem', color: 'var(--text-main)', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            checked={userForm.isApproved !== false}
                                            onChange={e => setUserForm({ ...userForm, isApproved: e.target.checked })}
                                        />
                                        Account Approved (Active Login)
                                    </label>

                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>{editingItem ? 'Update User' : 'Add User'}</button>
                                </form>
                            )}

                            {activeTab === 'clubs-cells' && clubCellModalMode === 'event' && selectedClubCell && (
                                <form onSubmit={handleClubCellEventSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                    {renderInput('Event Date', 'date', clubCellEventForm.date, e => setClubCellEventForm({ ...clubCellEventForm, date: e.target.value }), 'date')}
                                    {renderInput('Event Name / Title', 'title', clubCellEventForm.title, e => setClubCellEventForm({ ...clubCellEventForm, title: e.target.value }))}
                                    {renderInput('Description (Optional)', 'description', clubCellEventForm.description, e => setClubCellEventForm({ ...clubCellEventForm, description: e.target.value }), 'textarea', false)}
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            Event Images (Upload 1 or multiple — shown in &quot;View Images&quot; popup)
                                        </label>
                                        <ImageUpload
                                            multiple
                                            value=""
                                            placeholder="Drag & Drop or Click to Upload Event Image(s)"
                                            onMultiUpload={(urls) => {
                                                setClubCellEventForm(prev => {
                                                    const existing = Array.isArray(prev.images) ? prev.images : [];
                                                    const next = [...existing, ...urls.filter(u => u && !existing.includes(u))];
                                                    return { ...prev, images: next };
                                                });
                                            }}
                                        />
                                        {Array.isArray(clubCellEventForm.images) && clubCellEventForm.images.length > 0 && (
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '0.6rem', marginTop: '0.75rem' }}>
                                                {clubCellEventForm.images.map((imgUrl, idx) => (
                                                    <div key={idx} style={{ position: 'relative', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                        <img src={imgUrl} alt={`Event ${idx + 1}`} style={{ width: '100%', height: '80px', objectFit: 'cover', display: 'block' }} />
                                                        <button
                                                            type="button"
                                                            onClick={() => setClubCellEventForm(prev => ({
                                                                ...prev,
                                                                images: prev.images.filter((_, i) => i !== idx)
                                                            }))}
                                                            style={{ position: 'absolute', top: '4px', right: '4px', width: '22px', height: '22px', borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: 'white', cursor: 'pointer', fontWeight: 'bold' }}
                                                            title="Remove image"
                                                        >×</button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.75rem' }}>
                                        {editingClubCellEvent ? 'Update Event' : 'Add Event'}
                                    </button>
                                </form>
                            )}

                            {activeTab === 'clubs-cells' && clubCellModalMode !== 'event' && (
                                <form onSubmit={handleClubCellSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Category</label>
                                        <select
                                            className="custom-select"
                                            value={clubCellForm.category || 'Club'}
                                            onChange={e => setClubCellForm({ ...clubCellForm, category: e.target.value })}
                                            style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                        >
                                            <option value="Club">Club (including NSS)</option>
                                            <option value="Cell">Student Cell / Committee</option>
                                        </select>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                                        {renderInput('Name', 'name', clubCellForm.name, e => setClubCellForm({
                                            ...clubCellForm,
                                            name: e.target.value,
                                            ...(editingItem ? {} : { slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') })
                                        }))}
                                        {renderInput('Slug', 'slug', clubCellForm.slug, e => setClubCellForm({ ...clubCellForm, slug: e.target.value }))}
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                                        {renderInput('Tagline / Motto (Optional)', 'tagline', clubCellForm.tagline, e => setClubCellForm({ ...clubCellForm, tagline: e.target.value }), 'text', false)}
                                        {renderInput('Display Order', 'order', clubCellForm.order, e => setClubCellForm({ ...clubCellForm, order: e.target.value }), 'number', false)}
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            Primary Official Logo (NSS uses official NSS emblem automatically if left blank)
                                        </label>
                                        <ImageUpload value={clubCellForm.logo} onUpload={(url) => setClubCellForm({ ...clubCellForm, logo: url })} />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>
                                            Additional Official / Partner Logos (Optional)
                                        </label>
                                        <ImageUpload
                                            multiple
                                            value=""
                                            placeholder="Upload Extra Official Logos (Optional)"
                                            onMultiUpload={(urls) => {
                                                setClubCellForm(prev => {
                                                    const existing = Array.isArray(prev.logos) ? prev.logos : [];
                                                    return { ...prev, logos: [...existing, ...urls.filter(u => u && !existing.includes(u))] };
                                                });
                                            }}
                                        />
                                        {Array.isArray(clubCellForm.logos) && clubCellForm.logos.length > 0 && (
                                            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                                                {clubCellForm.logos.map((logoUrl, idx) => (
                                                    <div key={idx} style={{ position: 'relative', width: '64px', height: '64px', borderRadius: '10px', overflow: 'hidden', border: '1px solid var(--glass-border)', background: '#fff' }}>
                                                        <img src={logoUrl} alt={`Logo ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                                                        <button
                                                            type="button"
                                                            onClick={() => setClubCellForm(prev => ({ ...prev, logos: prev.logos.filter((_, i) => i !== idx) }))}
                                                            style={{ position: 'absolute', top: '2px', right: '2px', width: '18px', height: '18px', borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: '#fff', fontSize: '0.7rem', cursor: 'pointer' }}
                                                        >×</button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    {renderInput('About Description (2-3 Lines)', 'description', clubCellForm.description, e => setClubCellForm({ ...clubCellForm, description: e.target.value }), 'textarea', false)}
                                    {renderInput('Activities & Highlights Bullets (One per line)', 'activitiesText', clubCellForm.activitiesText, e => setClubCellForm({ ...clubCellForm, activitiesText: e.target.value }), 'textarea', false)}
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                                        {renderInput('Faculty Coordinator (Optional)', 'coordinator', clubCellForm.coordinator, e => setClubCellForm({ ...clubCellForm, coordinator: e.target.value }), 'text', false)}
                                        {renderInput('Registration Link (Optional)', 'registrationLink', clubCellForm.registrationLink, e => setClubCellForm({ ...clubCellForm, registrationLink: e.target.value }), 'text', false)}
                                    </div>
                                    <button type="submit" className="btn btn-primary" style={{ marginTop: '0.75rem' }}>
                                        {editingItem ? 'Save Club / Cell' : 'Create Club / Cell'}
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                )}

                {loading && (
                    <div style={{ textAlign: 'center', padding: '3rem' }}>
                        {/* Global Loader Active */}
                    </div>
                )}
                {error && <div style={{ textAlign: 'center', padding: '2rem', color: 'red' }}>Error: {error}</div>}

                {!loading && !error && (
                    <div style={{
                    background: 'var(--bg-card)',
                    padding: '2rem',
                    borderRadius: '16px',
                    border: '1px solid var(--glass-border)',
                    boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)'
                }}>

                    {/* SYLLABUS & CURRICULUM TAB - Full Control DepartmentManager */}
                    {activeTab === 'syllabus' && (
                        <div style={{ width: '100%' }}>
                            <DepartmentManager />
                        </div>
                    )}

                    {/* DEPARTMENTS TAB - Main UI */}
                    {activeTab === 'departments' && (
                        <>
                            {!selectedDepartment ? (
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                    {staticDepartments.map((dept) => (
                                        <div
                                            key={dept.id}
                                            onClick={() => setSelectedDepartment(dept)}
                                            style={{
                                                background: 'var(--bg-card)', padding: '2rem', borderRadius: '16px',
                                                border: '1px solid var(--glass-border)', cursor: 'pointer', transition: 'all 0.3s',
                                                display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '1rem'
                                            }}
                                            onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-5px)'}
                                            onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
                                        >
                                            <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'var(--glass-highlight)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', fontWeight: 'bold', color: 'var(--secondary)' }}>
                                                {dept.slug.substring(0, 2).toUpperCase()}
                                            </div>
                                            <div>
                                                <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem', color: 'var(--text-main)' }}>{dept.name}</h3>
                                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{dept.type} Program</div>
                                            </div>
                                            <button style={{ marginTop: 'auto', padding: '0.6rem 1.2rem', borderRadius: '50px', background: 'var(--primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '0.9rem' }}>Manage</button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid var(--glass-border)' }}>
                                        <button onClick={() => setSelectedDepartment(null)} style={{ background: 'var(--glass-highlight)', border: 'none', width: '40px', height: '40px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>←</button>
                                        <h2 style={{ fontSize: '1.8rem', margin: 0, color: 'var(--text-main)' }}>{selectedDepartment.name}</h2>
                                    </div>

                                    <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
                                        {['faculty', 'gallery', 'events', 'labs', 'mou', 'syllabus'].map(tab => (
                                            <button
                                                key={tab}
                                                onClick={() => setDeptTab(tab)}
                                                style={{
                                                    padding: '0.8rem 1.5rem', borderRadius: '12px',
                                                    background: deptTab === tab ? 'var(--primary)' : 'var(--glass-highlight)',
                                                    color: deptTab === tab ? 'white' : 'var(--text-muted)',
                                                    border: 'none', cursor: 'pointer', fontWeight: 'bold', textTransform: 'capitalize'
                                                }}
                                            >
                                                {tab === 'labs'
                                                    ? 'Laboratories (Labs)'
                                                    : tab === 'mou'
                                                        ? 'Industry Collaborations'
                                                        : tab === 'syllabus'
                                                            ? '📖 Syllabus & Curriculum'
                                                            : tab}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Sub-Tab Content */}
                                    {deptTab === 'faculty' && (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1.5rem' }}>
                                                <button
                                                    onClick={() => { setEditingItem(null); setFacultyForm({ name: '', designation: '', department: selectedDepartment.slug, order: 0 }); setShowModal(true); }}
                                                    className="btn btn-primary"
                                                >
                                                    + Add Faculty
                                                </button>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                                {deptFaculty.map(fac => (
                                                    <div key={fac._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--glass-border)', display: 'flex', gap: '1rem', alignItems: 'center' }}>
                                                        <div style={{ flex: 1 }}>
                                                            <h4 style={{ fontSize: '1.1rem', margin: '0 0 0.3rem 0', color: 'var(--text-main)' }}>{fac.name}</h4>
                                                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{fac.designation}</div>
                                                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.8rem' }}>
                                                                <button onClick={() => startEditFaculty(fac)} style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '4px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer', color: 'var(--primary)' }}>Edit</button>
                                                                <button onClick={() => deleteFaculty(fac._id)} style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem', borderRadius: '4px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer', color: 'red' }}>Delete</button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {deptTab === 'gallery' && (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                                <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                    Upload single or multiple images to show in the department gallery on the website.
                                                </span>
                                                <button
                                                    onClick={() => {
                                                        setEditingItem(null);
                                                        setGalleryEventForm({ eventName: '', date: '', image: '', photos: '[]', shortDescription: '', department: selectedDepartment.slug });
                                                        setShowModal(true);
                                                    }}
                                                    className="btn btn-primary"
                                                >
                                                    + Upload Gallery Photo(s)
                                                </button>
                                            </div>
                                            {(() => {
                                                const eventCards = (Array.isArray(deptGallery?.events) ? deptGallery.events : []).map(event => ({
                                                    kind: 'event',
                                                    _id: event._id,
                                                    raw: event,
                                                    photos: parseGalleryPhotos(event.photos, event.image),
                                                    title: event.eventName || 'Department Gallery',
                                                    date: event.date ? new Date(event.date).toLocaleDateString() : '',
                                                    badge: 'Gallery Album'
                                                }));
                                                const imageCards = (Array.isArray(deptGallery?.images) ? deptGallery.images : []).map(img => ({
                                                    kind: 'image',
                                                    _id: img._id,
                                                    raw: img,
                                                    photos: img.src ? [{ src: img.src, caption: img.caption || '' }] : [],
                                                    title: img.caption || 'Department Photo',
                                                    date: '',
                                                    badge: 'Single Photo'
                                                }));
                                                const profileCards = (Array.isArray(deptGallery?.departmentGallery) ? deptGallery.departmentGallery : []).map((g, i) => ({
                                                    kind: 'profile',
                                                    _id: g._id || String(i),
                                                    raw: g,
                                                    photos: parseGalleryPhotos([g]),
                                                    title: g.caption || g.title || 'Department Profile Photo',
                                                    date: g.date ? new Date(g.date).toLocaleDateString() : '',
                                                    badge: 'Profile Gallery'
                                                }));
                                                const allCards = [...eventCards, ...imageCards, ...profileCards].filter(c => c.photos.length > 0);

                                                return (
                                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                                        {allCards.map((card, cardIdx) => {
                                                            const coverSrc = card.photos[0]?.src;
                                                            return (
                                                                <div key={card._id || cardIdx} style={{ background: 'var(--bg-section)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                                    {coverSrc && (
                                                                        <div style={{ width: '100%', height: '180px', borderRadius: '12px', overflow: 'hidden', background: '#000', position: 'relative' }}>
                                                                            <img src={coverSrc} alt={card.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                                            <span style={{ position: 'absolute', top: '8px', right: '8px', padding: '3px 9px', borderRadius: '20px', background: 'rgba(0,0,0,0.72)', color: '#FCCA26', fontSize: '0.72rem', fontWeight: '700' }}>
                                                                                {card.photos.length} {card.photos.length === 1 ? 'Photo' : 'Photos'}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                                                        <h4 style={{ fontSize: '1.05rem', margin: 0, color: 'var(--text-main)' }}>{card.title}</h4>
                                                                        <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{card.badge}</span>
                                                                    </div>
                                                                    {card.date && <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{card.date}</div>}
                                                                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                                                                        {card.kind === 'event' && (
                                                                            <button
                                                                                onClick={() => {
                                                                                    setEditingItem(card.raw);
                                                                                    setGalleryEventForm({
                                                                                        ...card.raw,
                                                                                        image: coverSrc || '',
                                                                                        date: card.raw.date ? String(card.raw.date).split('T')[0] : '',
                                                                                        photos: JSON.stringify(card.photos, null, 2),
                                                                                        department: selectedDepartment.slug
                                                                                    });
                                                                                    setShowModal(true);
                                                                                }}
                                                                                style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer', color: 'var(--text-main)' }}
                                                                            >Edit</button>
                                                                        )}
                                                                        <button
                                                                            onClick={() => handleDeleteDeptGalleryPhoto(card._id)}
                                                                            style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'rgba(255,0,0,0.1)', color: 'red', border: 'none', cursor: 'pointer' }}
                                                                        >Delete</button>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                        {allCards.length === 0 && (
                                                            <div style={{ gridColumn: '1 / -1', padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                                No gallery photos uploaded yet for this department. Click "+ Upload Gallery Photo(s)" above to add one!
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })()}
                                        </div>
                                    )}

                                    {deptTab === 'events' && (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1.5rem' }}>
                                                <button
                                                    onClick={() => { setEditingItem(null); setNewsForm({ title: '', date: '', desc: '', image: '', pdf_url: '', category: selectedDepartment.slug }); setShowModal(true); }}
                                                    className="btn btn-primary"
                                                >
                                                    + Add Department Event
                                                </button>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                                {deptEvents.map(evt => (
                                                    <div key={evt._id} style={{ background: 'var(--bg-section)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                        {evt.image && (
                                                            <div style={{ width: '100%', height: '150px', borderRadius: '12px', overflow: 'hidden', background: '#000' }}>
                                                                <img src={evt.image} alt={evt.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                            </div>
                                                        )}
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                                                            <h4 style={{ fontSize: '1.1rem', margin: 0, color: 'var(--text-main)', lineHeight: '1.3' }}>{evt.title}</h4>
                                                            {evt.pdf_url && (
                                                                <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '6px', background: 'rgba(248, 113, 113, 0.15)', color: '#f87171', border: '1px solid rgba(248, 113, 113, 0.3)', fontWeight: '700', whiteSpace: 'nowrap' }}>
                                                                    PDF
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{evt.date ? new Date(evt.date).toLocaleDateString() : ''}</div>
                                                        {evt.desc && (
                                                            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                                {evt.desc}
                                                            </p>
                                                        )}
                                                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto', paddingTop: '0.5rem', borderTop: '1px solid var(--glass-border)' }}>
                                                            <button onClick={() => { setEditingItem(evt); setNewsForm({ image: evt.image || '', title: evt.title || '', date: evt.date || '', category: selectedDepartment.slug, desc: evt.desc || '', pdf_url: evt.pdf_url || '' }); setShowModal(true); }} style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer' }}>Edit</button>
                                                            <button onClick={() => handleGenericDelete(evt._id, `/api/news-events`, setDeptEvents)} style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'rgba(255,0,0,0.1)', color: 'red', border: 'none', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {deptTab === 'labs' && (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '1.5rem' }}>
                                                <button
                                                    onClick={() => { setEditingItem(null); setDeptLabForm({ name: '', image: '', description: '', equipment: '', order: deptLabs.length + 1, department: selectedDepartment.slug }); setShowModal(true); }}
                                                    className="btn btn-primary"
                                                >
                                                    + Add Laboratory
                                                </button>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
                                                {deptLabs.map(lab => (
                                                    <div key={lab._id} style={{ background: 'var(--bg-section)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                        {lab.image && (
                                                            <div style={{ width: '100%', height: '160px', borderRadius: '12px', overflow: 'hidden', background: '#000' }}>
                                                                <img src={lab.image} alt={lab.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                            </div>
                                                        )}
                                                        <h4 style={{ fontSize: '1.15rem', margin: 0, color: 'var(--text-main)', lineHeight: '1.3' }}>{lab.name}</h4>
                                                        {lab.description && (
                                                            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                                                {lab.description}
                                                            </p>
                                                        )}
                                                        {lab.equipment && (
                                                            <div style={{ fontSize: '0.8rem', color: 'var(--secondary)', fontWeight: '700' }}>
                                                                Key Equipment: <span style={{ color: 'var(--text-muted)', fontWeight: 'normal' }}>{lab.equipment}</span>
                                                            </div>
                                                        )}
                                                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto', paddingTop: '0.5rem', borderTop: '1px solid var(--glass-border)' }}>
                                                            <button onClick={() => { setEditingItem(lab); setDeptLabForm({ name: lab.name || '', image: lab.image || '', description: lab.description || '', equipment: lab.equipment || '', order: lab.order || 0, department: selectedDepartment.slug }); setShowModal(true); }} style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer' }}>Edit</button>
                                                            <button onClick={() => handleGenericDelete(lab._id, `/api/department-labs`, setDeptLabs)} style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'rgba(255,0,0,0.1)', color: 'red', border: 'none', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                ))}
                                                {deptLabs.length === 0 && (
                                                    <div style={{ gridColumn: '1 / -1', padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                        No laboratories added yet for this department. Click "+ Add Laboratory" above to upload lab photos and equipment details!
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {deptTab === 'mou' && (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                                <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                    Add or edit Industry Collaborations &amp; MoUs shown under &quot;Industry Collaborations&quot; on the department website.
                                                </span>
                                                <button
                                                    onClick={() => {
                                                        setEditingItem(null);
                                                        setDeptMouForm({ partner: '', purpose: '', year: String(new Date().getFullYear()), benefits: '', logo: '', documentUrl: '' });
                                                        setShowModal(true);
                                                    }}
                                                    className="btn btn-primary"
                                                >
                                                    + Add Industry Collaboration
                                                </button>
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                                                {deptMous.map((mou, idx) => (
                                                    <div key={mou._id || idx} style={{ background: 'var(--bg-section)', padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                                                {mou.logo && (
                                                                    <img src={mou.logo} alt={mou.partner} style={{ width: '44px', height: '44px', borderRadius: '8px', objectFit: 'cover', background: '#fff' }} />
                                                                )}
                                                                <h4 style={{ fontSize: '1.1rem', margin: 0, color: 'var(--text-main)', lineHeight: '1.3' }}>{mou.partner}</h4>
                                                            </div>
                                                            {mou.year && (
                                                                <span style={{ padding: '3px 10px', borderRadius: '20px', background: 'rgba(230, 182, 39, 0.14)', color: 'var(--secondary)', fontSize: '0.78rem', fontWeight: '800', whiteSpace: 'nowrap' }}>
                                                                    {mou.year}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {mou.purpose && (
                                                            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: 0, lineHeight: '1.5' }}>
                                                                {mou.purpose}
                                                            </p>
                                                        )}
                                                        {mou.benefits && (
                                                            <div style={{ fontSize: '0.82rem', color: 'var(--secondary)', fontWeight: '700' }}>
                                                                Focus: <span style={{ color: 'var(--text-muted)', fontWeight: 'normal' }}>{mou.benefits}</span>
                                                            </div>
                                                        )}
                                                        {mou.documentUrl && (
                                                            <a href={mou.documentUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.82rem', color: '#60a5fa', textDecoration: 'underline', width: 'fit-content' }}>
                                                                View MoU PDF
                                                            </a>
                                                        )}
                                                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto', paddingTop: '0.5rem', borderTop: '1px solid var(--glass-border)' }}>
                                                            <button
                                                                onClick={() => {
                                                                    setEditingItem({ ...mou, _staticIndex: idx });
                                                                    setDeptMouForm({
                                                                        partner: mou.partner || '',
                                                                        purpose: mou.purpose || '',
                                                                        year: mou.year || '',
                                                                        benefits: mou.benefits || '',
                                                                        logo: mou.logo || '',
                                                                        documentUrl: mou.documentUrl || ''
                                                                    });
                                                                    setShowModal(true);
                                                                }}
                                                                style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--glass-highlight)', border: 'none', cursor: 'pointer' }}
                                                            >Edit</button>
                                                            <button
                                                                onClick={() => handleDeleteDeptMou(mou._id || `static-${idx}`)}
                                                                style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'rgba(255,0,0,0.1)', color: 'red', border: 'none', cursor: 'pointer' }}
                                                            >Delete</button>
                                                        </div>
                                                    </div>
                                                ))}
                                                {deptMous.length === 0 && (
                                                    <div style={{ gridColumn: '1 / -1', padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                        No Industry Collaborations added yet for this department. Click &quot;+ Add Industry Collaboration&quot; above to add MoUs and industry partners!
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                            {deptTab === 'syllabus' && (
                                                <div style={{ width: '100%', marginTop: '1rem' }}>
                                                    <DepartmentManager />
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </>
                            )}

                            {/* MISSION & VISION TAB */}
                            {activeTab === 'mission' && (
                                <div style={{ display: 'grid', gap: '2rem' }}>
                                    <div>
                                        <h2 style={{ marginBottom: '1rem' }}>Vision Statement</h2>
                                        <div style={{ display: 'flex', gap: '1rem' }}>
                                            <textarea
                                                value={missionVision?.vision || ''}
                                                onChange={(e) => setMissionVision({ ...(missionVision || { mission: [] }), vision: e.target.value })}
                                                style={{ width: '100%', padding: '1rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px' }}
                                            />
                                            <button
                                                onClick={() => handleUpdateMissionVision(missionVision)}
                                                className="btn btn-primary"
                                                style={{ height: 'fit-content' }}
                                            >
                                                Save
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <h2 style={{ marginBottom: '1rem' }}>Mission Points</h2>
                                        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
                                            <input
                                                type="text"
                                                value={missionForm.point}
                                                onChange={(e) => setMissionForm({ point: e.target.value })}
                                                placeholder="Add new mission point..."
                                                style={{ flex: 1, padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)' }}
                                                onKeyDown={(e) => e.key === 'Enter' && addMissionPoint()}
                                            />
                                            <button onClick={addMissionPoint} className="btn btn-primary">Add</button>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                            {(missionVision?.mission || []).map((m, i) => (
                                                <div key={i} style={{ padding: '0.8rem', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <span>{m}</span>
                                                    <button onClick={() => deleteMissionPoint(i)} style={{ color: '#ff4444', background: 'transparent', border: 'none', cursor: 'pointer' }}>×</button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* LIBRARY MANAGEMENT TAB */}
                            {activeTab === 'library' && (
                                <div>
                                    {renderSingletonForm(libraryData, setLibraryData, '/api/library', [
                                        { type: 'header', label: 'Overview Section' },
                                        { key: 'overview.title', label: 'Main Title', type: 'text' }, // Note: renderSingletonForm needs to support nested keys or we need a wrapper. 
                                        // Actually renderSingletonForm is too simple for this nested structure. I will render a custom form here.
                                    ])}
                                    {/* Custom Form for Library because generic one is too simple */}
                                    <div style={{ display: 'grid', gap: '2rem' }}>
                                        <div style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px' }}>
                                            <h3 style={{ marginBottom: '1rem', color: 'var(--secondary)' }}>Overview</h3>
                                            {renderInput('Title', 'title', libraryData?.overview?.title || '', e => setLibraryData({ ...libraryData, overview: { ...libraryData.overview, title: e.target.value } }))}
                                            {renderInput('Subtitle', 'subtitle', libraryData?.overview?.subtitle || '', e => setLibraryData({ ...libraryData, overview: { ...libraryData.overview, subtitle: e.target.value } }))}
                                            <div style={{ margin: '1rem 0' }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                                <textarea
                                                    value={libraryData?.overview?.description || ''}
                                                    onChange={e => setLibraryData({ ...libraryData, overview: { ...libraryData.overview, description: e.target.value } })}
                                                    style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '120px' }}
                                                />
                                            </div>
                                            <div style={{ marginBottom: '1rem' }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Hero Image</label>
                                                <ImageUpload value={libraryData?.overview?.image || ''} onUpload={(url) => setLibraryData({ ...libraryData, overview: { ...libraryData.overview, image: url } })} />
                                            </div>
                                        </div>

                                        <DynamicJsonBuilder
                                            label="Stats (e.g. Books: 35000+)"
                                            value={JSON.stringify(libraryData?.overview?.stats || [])}
                                            onChange={(val) => setLibraryData({ ...libraryData, overview: { ...libraryData.overview, stats: JSON.parse(val) } })}
                                            fields={[{ key: 'label', label: 'Label' }, { key: 'value', label: 'Value' }]}
                                        />

                                        <DynamicJsonBuilder
                                            label="E-Resources"
                                            value={JSON.stringify(libraryData?.eResources || [])}
                                            onChange={(val) => setLibraryData({ ...libraryData, eResources: JSON.parse(val) })}
                                            fields={[{ key: 'name', label: 'Name' }, { key: 'desc', label: 'Description' }, { key: 'link', label: 'Link' }, { key: 'logo', label: 'Logo', type: 'image' }]}
                                        />

                                        <DynamicJsonBuilder
                                            label="Open Access Resources"
                                            value={JSON.stringify(libraryData?.openAccess || [])}
                                            onChange={(val) => setLibraryData({ ...libraryData, openAccess: JSON.parse(val) })}
                                            fields={[{ key: 'name', label: 'Name' }, { key: 'url', label: 'URL' }, { key: 'logo', label: 'Logo', type: 'image' }]}
                                        />

                                        <div style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px' }}>
                                            <h3 style={{ marginBottom: '1rem', color: 'var(--secondary)' }}>NDLI Club</h3>
                                            <div style={{ margin: '1rem 0' }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                                <textarea
                                                    value={libraryData?.ndli?.description || ''}
                                                    onChange={e => setLibraryData({ ...libraryData, ndli: { ...libraryData.ndli, description: e.target.value } })}
                                                    style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '80px' }}
                                                />
                                            </div>
                                            {/* Simple List for Benefits */}
                                            <DynamicJsonBuilder
                                                label="Benefits"
                                                value={JSON.stringify((libraryData?.ndli?.benefits || []).map(b => ({ text: b })))}
                                                onChange={(val) => setLibraryData({ ...libraryData, ndli: { ...libraryData.ndli, benefits: JSON.parse(val).map(x => x.text) } })}
                                                fields={[{ key: 'text', label: 'Benefit Point' }]}
                                            />
                                        </div>

                                        <DynamicJsonBuilder
                                            label="Rules & Regulations"
                                            value={JSON.stringify((libraryData?.rules || []).map(r => ({ text: r })))}
                                            onChange={(val) => setLibraryData({ ...libraryData, rules: JSON.parse(val).map(x => x.text) })}
                                            fields={[{ key: 'text', label: 'Rule' }]}
                                        />

                                        <div style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px' }}>
                                            <h3 style={{ marginBottom: '1rem', color: '#2196F3' }}>Web OPAC</h3>
                                            <div style={{ margin: '1rem 0' }}>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                                <textarea
                                                    value={libraryData?.opac?.description || ''}
                                                    onChange={e => setLibraryData({ ...libraryData, opac: { ...libraryData.opac, description: e.target.value } })}
                                                    style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '80px' }}
                                                />
                                            </div>
                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                                {renderInput('CTA Button Text', 'cta', libraryData?.opac?.cta || '', e => setLibraryData({ ...libraryData, opac: { ...libraryData.opac, cta: e.target.value } }))}
                                                {renderInput('Link URL', 'link', libraryData?.opac?.link || '', e => setLibraryData({ ...libraryData, opac: { ...libraryData.opac, link: e.target.value } }))}
                                            </div>
                                        </div>

                                        <DynamicJsonBuilder
                                            label="Staff"
                                            value={JSON.stringify(libraryData?.staff || [])}
                                            onChange={(val) => setLibraryData({ ...libraryData, staff: JSON.parse(val) })}
                                            fields={[{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }]}
                                        />

                                        <DynamicJsonBuilder
                                            label="Gallery Images"
                                            value={JSON.stringify((libraryData?.gallery || []).map(r => ({ url: r })))}
                                            onChange={(val) => setLibraryData({ ...libraryData, gallery: JSON.parse(val).map(x => x.url) })}
                                            fields={[{ key: 'url', label: 'Image', type: 'image' }]}
                                        />

                                        <button
                                            onClick={async () => {
                                                try {
                                                    const res = await fetch(`${API_BASE_URL}/api/library`, {
                                                        method: 'PUT',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify(libraryData)
                                                    });
                                                    if (res.ok) alert('Library Updated!');
                                                    else alert('Failed to update');
                                                } catch (e) { alert('Error updating'); }
                                            }}
                                            className="btn btn-primary"
                                        >
                                            Save All Library Changes
                                        </button>
                                    </div>
                                </div>
                            )}



                            {/* FEST PAGE TAB */}
                            {activeTab === 'fest' && (
                                <div>
                                    {festPageData ? (
                                        <form onSubmit={handleFestPageSubmit} style={{ display: 'grid', gap: '1rem', background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                                            <h2 style={{ marginBottom: '1.5rem' }}>Configure Fest Page</h2>
                                            {renderInput('Fest Title', 'title', festPageData.title, e => setFestPageData({ ...festPageData, title: e.target.value }))}
                                            {renderInput('Subtitle', 'subtitle', festPageData.subtitle, e => setFestPageData({ ...festPageData, subtitle: e.target.value }))}

                                            <DynamicJsonBuilder
                                                label="Fest Events"
                                                value={JSON.stringify(festPageData.events || [])}
                                                onChange={(val) => setFestPageData({ ...festPageData, events: JSON.parse(val) })}
                                                fields={[
                                                    { key: 'title', label: 'Event Title' },
                                                    { key: 'date', label: 'Date', type: 'date' },
                                                    { key: 'description', label: 'Short Description', type: 'textarea' },
                                                    { key: 'image', label: 'Main Image', type: 'image' },
                                                    { key: 'images', label: 'Gallery Images', type: 'image-list' }
                                                ]}
                                            />
                                            <div>
                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'block' }}>Hero Image</label>
                                                <ImageUpload value={festPageData.heroImage} onUpload={(url) => setFestPageData({ ...festPageData, heroImage: url })} />
                                            </div>
                                            <button type="submit" className="btn btn-primary" style={{ marginTop: '1rem' }}>Update Fest Page</button>
                                        </form>
                                    ) : (
                                        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading Fest Data...</div>
                                    )}
                                </div>
                            )}

                            {/* CORE BELIEFS TAB */}
                            {
                                activeTab === 'beliefs' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Core Beliefs</h2>
                                            <button onClick={() => { setEditingItem(null); setBeliefForm({ icon: 'FaStar', title: '', description: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Belief</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {coreBeliefs.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                                                    <div style={{ marginBottom: '1rem', color: 'var(--primary)', fontSize: '1.5rem' }}>
                                                        {/* Display icon name just as text for admin, or simple representation */}
                                                        <span style={{ fontFamily: 'monospace', background: 'rgba(0,0,0,0.2)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.9rem' }}>{item.icon}</span>
                                                    </div>
                                                    <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>{item.title}</h3>
                                                    <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.description}</p>
                                                    <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setBeliefForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* UG & PG COURSES REMOVED */}

                            {/* RESEARCH COURSES TAB */}
                            {
                                activeTab === 'research-courses' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Research Courses</h2>
                                            <button onClick={() => { setEditingItem(null); setUgCourseForm({ title: '', description: '', duration: '', eligibility: '', image: '', fees: '', category: 'Research' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Research Course</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {researchCourses.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.image} alt={item.title} style={{ width: '100%', height: '150px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <span style={{ fontSize: '0.75rem', background: 'var(--primary)', color: 'white', padding: '2px 8px', borderRadius: '4px', float: 'right' }}>{item.category || 'Research'}</span>
                                                        <h3 style={{ fontSize: '1.2rem' }}>{item.title}</h3>
                                                        <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.5rem 0' }}>
                                                            <p><strong>Duration:</strong> {item.duration}</p>
                                                            <p><strong>Fees:</strong> {item.fees}</p>
                                                        </div>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.description}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setUgCourseForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* MANAGEMENT SUB-CATEGORIES TABS - REUSABLE COMPONENT LOGIC */}
                            {
                                ['leadership', 'administration', 'governance', 'chairperson', 'secretary', 'correspondent', 'principal', 'deans', 'founder', 'management'].includes(activeTab) && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>{activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} Team</h2>
                                            <button onClick={() => {
                                                setEditingItem(null);
                                                // Default category based on activeTab
                                                let defaultCat = 'management';
                                                if (['chairperson', 'secretary', 'correspondent', 'principal', 'dean', 'founder'].includes(activeTab)) defaultCat = activeTab;
                                                if (activeTab === 'deans') defaultCat = 'dean';
                                                if (activeTab === 'administration') defaultCat = 'administration';
                                                if (activeTab === 'governance') defaultCat = 'governance';
                                                if (activeTab === 'leadership') defaultCat = 'management'; // Leadership usually general management?

                                                setMgmtForm({ name: '', designation: '', image_url: '', message: '', category: defaultCat, social: { facebook: '', instagram: '', x: '' } });
                                                setShowModal(true);
                                            }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Member</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
                                            {managementMembers.filter(item => {
                                                if (activeTab === 'management') return true; // Show all if generic tab (hidden now but logical fallback)
                                                if (activeTab === 'leadership') return item.category === 'management';
                                                if (activeTab === 'deans') return item.category === 'dean';
                                                return item.category === activeTab;
                                            }).map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid #FFD700' }}>
                                                    <img src={item.image_url} alt={item.name} style={{ width: '100%', height: '250px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.2rem' }}>{item.name}</h3>
                                                        <p style={{ color: 'var(--primary)', marginBottom: '0.5rem' }}>{item.designation}</p>
                                                        <div style={{ marginBottom: '0.5rem' }}>
                                                            <span style={{ fontSize: '0.8rem', background: 'var(--glass-border)', padding: '2px 6px', borderRadius: '4px' }}>{item.category}</span>
                                                        </div>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', marginBottom: '1rem' }}>{item.message}</p>
                                                        <div>{renderActionButtons(item, setMgmtForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* ADMISSIONS TAB */}
                            {
                                activeTab === 'admissions' && (
                                    <div style={{ overflowX: 'auto' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2 style={{ margin: 0 }}>Admissions</h2>
                                            <button
                                                onClick={handleExportAdmissions}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '800px' }}>
                                            <thead>
                                                <tr style={{ background: 'rgba(0,0,0,0.2)', textAlign: 'left' }}>
                                                    <th style={{ padding: '1rem' }}>Name</th>
                                                    <th style={{ padding: '1rem' }}>Email</th>
                                                    <th style={{ padding: '1rem' }}>Phone</th>
                                                    <th style={{ padding: '1rem' }}>Course</th>
                                                    <th style={{ padding: '1rem' }}>Community</th>
                                                    <th style={{ padding: '1rem' }}>District</th>
                                                    <th style={{ padding: '1rem' }}>Status</th>
                                                    <th style={{ padding: '1rem' }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {admissions.map(admission => (
                                                    <tr key={admission._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                        <td style={{ padding: '1rem' }}>{admission.name}</td>
                                                        <td style={{ padding: '1rem' }}>{admission.email}</td>
                                                        <td style={{ padding: '1rem' }}>{admission.phone}</td>
                                                        <td style={{ padding: '1rem' }}>{admission.course}</td>
                                                        <td style={{ padding: '1rem' }}>{admission.community}</td>
                                                        <td style={{ padding: '1rem' }}>{admission.district}</td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <select
                                                                value={admission.status || 'Pending'}
                                                                onChange={(e) => handleUpdateAdmissionStatus(admission._id, e.target.value)}
                                                                className="custom-select"
                                                            >
                                                                <option value="Pending">Pending</option>
                                                                <option value="Reviewed">Reviewed</option>
                                                                <option value="Accepted">Accepted</option>
                                                                <option value="Rejected">Rejected</option>
                                                            </select>
                                                        </td>
                                                        <td style={{ padding: '1rem' }}>
                                                            <button onClick={() => handleGenericDelete(admission._id, '/api/admissions', setAdmissions)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.5rem 1rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )
                            }

                            {/* SCHOLARSHIPS TAB */}
                            {
                                activeTab === 'scholarships' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Scholarships</h2>
                                            <button onClick={() => { setEditingItem(null); setScholarshipForm({ name: '', provider: '', amount: '', eligibility: '', deadline: '', link: '', description: '', category: 'Merit' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Scholarship</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {scholarships.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '1rem' }}>
                                                        <div>
                                                            <span style={{ fontSize: '0.75rem', background: 'var(--primary)', color: 'white', padding: '2px 8px', borderRadius: '4px', marginBottom: '0.5rem', display: 'inline-block' }}>{item.category}</span>
                                                            <h3 style={{ fontSize: '1.2rem', margin: 0 }}>{item.name}</h3>
                                                            <p style={{ fontSize: '0.9rem', color: 'var(--text-highlight)' }}>{item.provider}</p>
                                                        </div>
                                                    </div>
                                                    <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                                        <div><strong>Amount:</strong> {item.amount}</div>
                                                        <div><strong>Eligibility:</strong> {item.eligibility}</div>
                                                        <div><strong>Deadline:</strong> {item.deadline}</div>
                                                    </div>
                                                    <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setScholarshipForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* SESSIONS TAB */}
                            {
                                activeTab === 'sessions' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Sessions List</h2>
                                            <button onClick={() => { setEditingItem(null); setSessionForm({ title: '', startDate: '', endDate: '', status: 'Upcoming', description: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Session</button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                <thead><tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}><th style={{ padding: '1rem' }}>Title</th><th style={{ padding: '1rem' }}>Dates</th><th style={{ padding: '1rem' }}>Status</th><th style={{ padding: '1rem' }}>Actions</th></tr></thead>
                                                <tbody>
                                                    {sessions.map(item => (
                                                        <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                            <td style={{ padding: '1rem' }}>{item.title}</td>
                                                            <td style={{ padding: '1rem' }}>{new Date(item.startDate).toLocaleDateString()} - {new Date(item.endDate).toLocaleDateString()}</td>
                                                            <td style={{ padding: '1rem' }}>{item.status}</td>
                                                            <td style={{ padding: '1rem' }}>{renderActionButtons(item, setSessionForm)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* HERO TAB */}
                            {
                                activeTab === 'hero' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Hero Slides</h2>
                                            <button onClick={() => { setEditingItem(null); setHeroForm({ image: '', title: '', subtitle: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Slide</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
                                            {heroSlides.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.image} alt={item.title} style={{ width: '100%', height: '150px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.1rem' }}>{item.title}</h3>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.subtitle}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setHeroForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* PAGE HEROES MANAGER TAB */}
                            {activeTab === 'pageHeroes' && (
                                <div>
                                    <h2 style={{ marginBottom: '1.5rem' }}>Manage Page Hero Images</h2>
                                    <p style={{ marginBottom: '2rem', color: 'var(--text-muted)' }}>
                                        Update the top banner image for all dynamic pages, departments, and the library.
                                        (These images appear at the top of the respective pages)
                                    </p>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                                        {pageHeroes.map(hero => (
                                            <div key={hero.id} style={{ background: 'var(--bg-section)', borderRadius: '12px', border: '1px solid var(--glass-border)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                                                <div style={{ height: '180px', background: '#000', position: 'relative' }}>
                                                    {hero.image ? (
                                                        <img src={hero.image} alt={hero.title} style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.6 }} />
                                                    ) : (
                                                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>No Image</div>
                                                    )}
                                                    <div style={{ position: 'absolute', inset: 0, padding: '1rem', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'linear-gradient(to top, rgba(0,0,0,0.9), transparent)' }}>
                                                        <div style={{ color: 'var(--primary)', fontSize: '0.7rem', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '0.2rem' }}>{hero.type} | /{hero.slug}</div>
                                                        <div style={{ color: 'white', fontWeight: 'bold', fontSize: '1.1rem' }}>{hero.title || 'Untitled Page'}</div>
                                                        <div style={{ color: '#ccc', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{hero.subtitle || 'No subtitle set'}</div>
                                                    </div>
                                                </div>
                                                <div style={{ padding: '1.2rem', display: 'grid', gap: '0.8rem' }}>
                                                    <div>
                                                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Page Title</label>
                                                        <input
                                                            type="text"
                                                            value={hero.title || ''}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                setPageHeroes(prev => prev.map(h => h.id === hero.id ? { ...h, title: val } : h));
                                                            }}
                                                            style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', fontSize: '0.9rem' }}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Subtitle / Description</label>
                                                        <input
                                                            type="text"
                                                            value={hero.subtitle || ''}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                setPageHeroes(prev => prev.map(h => h.id === hero.id ? { ...h, subtitle: val } : h));
                                                            }}
                                                            style={{ width: '100%', padding: '0.5rem', borderRadius: '4px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', fontSize: '0.9rem' }}
                                                        />
                                                    </div>
                                                    <div>
                                                        <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Hero Image</label>
                                                        <ImageUpload
                                                            value={hero.image}
                                                            onUpload={(url) => {
                                                                setPageHeroes(prev => prev.map(h => h.id === hero.id ? { ...h, image: url } : h));
                                                            }}
                                                        />
                                                    </div>
                                                    <button
                                                        onClick={async () => {
                                                            try {
                                                                const res = await fetch(`${API_BASE_URL}/api/update-hero`, {
                                                                    method: 'PUT',
                                                                    headers: { 'Content-Type': 'application/json' },
                                                                    body: JSON.stringify({
                                                                        type: hero.type,
                                                                        id: hero.id,
                                                                        slug: hero.slug,
                                                                        image: hero.image,
                                                                        title: hero.title,
                                                                        subtitle: hero.subtitle
                                                                    })
                                                                });
                                                                if (res.ok) {
                                                                    alert(`Successfully updated hero for ${hero.slug}`);
                                                                } else {
                                                                    alert('Failed to save to server');
                                                                }
                                                            } catch (e) {
                                                                alert('Error updating hero');
                                                            }
                                                        }}
                                                        style={{ marginTop: '0.5rem', background: 'var(--primary)', color: 'var(--bg-dark)', border: 'none', padding: '0.6rem', borderRadius: '6px', fontWeight: 'bold', cursor: 'pointer' }}
                                                    >
                                                        Save Hero Settings
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}


                            {/* ABOUT / FACULTY stats TAB */}
                            {
                                activeTab === 'about' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Faculty / Stats</h2>
                                            <button onClick={() => { setEditingItem(null); setFacultyStatForm({ value: '', label: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Stat</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
                                            {facultyStats.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', textAlign: 'center', border: '1px solid var(--glass-border)' }}>
                                                    <h3 style={{ fontSize: '2rem', color: 'var(--primary)' }}>{item.value}</h3>
                                                    <p style={{ fontSize: '0.9rem' }}>{item.label}</p>
                                                    <div style={{ marginTop: '1rem', justifyContent: 'center', display: 'flex' }}>{renderActionButtons(item, setFacultyStatForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* PROGRAMS TAB */}
                            {
                                activeTab === 'programs' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Programs</h2>
                                            <button onClick={() => { setEditingItem(null); setProgramForm({ title: '', subtitle: '', description: '', image: '', color: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Program</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {programs.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    {item.image && (
                                                        <img
                                                            src={item.image}
                                                            alt={item.title}
                                                            style={{ width: '100%', height: '150px', objectFit: 'cover' }}
                                                        />
                                                    )}
                                                    <div style={{ height: '5px', background: `linear-gradient(to right, var(--primary), var(--secondary))` }}></div>
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.2rem' }}>{item.title}</h3>
                                                        <p style={{ fontSize: '0.85rem', color: 'var(--text-highlight)' }}>{item.subtitle}</p>
                                                        <p style={{ fontSize: '0.9rem', margin: '0.5rem 0', color: 'var(--text-muted)' }}>{item.description}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setProgramForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* NEWS & EVENTS TAB */}
                            {
                                activeTab === 'news' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>News & Events</h2>
                                            <button onClick={() => { setEditingItem(null); setNewsForm({ image: '', title: '', date: '', time: '', venue: '', category: 'News', desc: '', content: '', pdf_url: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add News/Event</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
                                            {newsEvents.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.image} alt={item.title} style={{ width: '100%', height: '150px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                            <span>{item.date}</span>
                                                            <span>{item.category}</span>
                                                        </div>
                                                        <h3 style={{ fontSize: '1.1rem', margin: '0.5rem 0' }}>{item.title}</h3>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.desc}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setNewsForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }



                            {/* TICKER ALERTS TAB */}
                            {
                                activeTab === 'ticker-alerts' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Ticker Alerts</h2>
                                            <button onClick={() => { setEditingItem(null); setTickerForm({ message: '', link: '#', type: 'info', isActive: true }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Alert</button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Message</th>
                                                        <th style={{ padding: '1rem' }}>Type</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {tickerAlerts.map(item => (
                                                        <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                            <td style={{ padding: '1rem' }}>{item.message}</td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <span style={{
                                                                    padding: '2px 8px', borderRadius: '4px', fontSize: '0.85rem',
                                                                    background: item.type === 'danger' ? 'rgba(239, 68, 68, 0.2)' : item.type === 'warning' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(59, 130, 246, 0.2)',
                                                                    color: item.type === 'danger' ? '#ef4444' : item.type === 'warning' ? '#f59e0b' : '#3b82f6'
                                                                }}>
                                                                    {String(item.type || 'info').toUpperCase()}
                                                                </span>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>{item.isActive ? 'Active' : 'Inactive'}</td>
                                                            <td style={{ padding: '1rem' }}>{renderActionButtons(item, setTickerForm)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* POPUP ALERT TAB */}
                            {
                                activeTab === 'popup-alert' && (
                                    <div>
                                        <h2 style={{ marginBottom: '1.5rem' }}>Popup Alert Setting</h2>
                                        <div style={{ background: 'var(--bg-section)', padding: '2rem', borderRadius: '1rem', border: '1px solid var(--glass-border)', maxWidth: '600px' }}>
                                            <form onSubmit={async (e) => {
                                                e.preventDefault();
                                                try {
                                                    const res = await fetch(`${API_BASE_URL}/api/popup-alert`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify(popupAlert)
                                                    });
                                                    if (res.ok) {
                                                        const saved = await res.json();
                                                        setPopupAlert(saved);
                                                        alert('Popup settings saved!');
                                                    } else {
                                                        alert('Failed to save');
                                                    }
                                                } catch (err) { alert('Error saving'); }
                                            }}>
                                                <div style={{ marginBottom: '1rem' }}>
                                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Popup Image</label>
                                                    <ImageUpload
                                                        value={popupAlert?.image || ''}
                                                        onUpload={(url) => setPopupAlert(prev => ({ ...prev, image: url }))}
                                                    />
                                                </div>

                                                <div style={{ marginBottom: '1rem' }}>
                                                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-muted)' }}>Link URL (Optional)</label>
                                                    <input
                                                        type="text"
                                                        value={popupAlert?.link || ''}
                                                        onChange={(e) => setPopupAlert(prev => ({ ...prev, link: e.target.value }))}
                                                        style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', color: 'var(--text-main)' }}
                                                        placeholder="https://..."
                                                    />
                                                </div>

                                                <div style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={popupAlert?.isVisible ?? true}
                                                        onChange={(e) => setPopupAlert(prev => ({ ...prev, isVisible: e.target.checked }))}
                                                        id="popupVisible"
                                                        style={{ width: '20px', height: '20px' }}
                                                    />
                                                    <label htmlFor="popupVisible" style={{ cursor: 'pointer', color: 'var(--text-main)' }}>Enable Popup on Home Page</label>
                                                </div>

                                                <button type="submit" className="btn btn-primary">Save Settings</button>
                                            </form>
                                        </div>
                                    </div>
                                )
                            }

                            {/* DEPARTMENTS TAB */}
                            {
                                activeTab === 'departments' && !selectedDepartment && (
                                    <div style={{ marginTop: '2.5rem', paddingTop: '2rem', borderTop: '1px solid var(--glass-border)' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Database Department Profiles</h2>
                                            <div style={{ display: 'flex', gap: '1rem' }}>
                                                <button onClick={() => { setEditingItem(null); setDeptTab('details'); setDeptForm({ slug: '', type: 'UG', order: 0, name: '', heroImage: '', overview: '', brochure: '', studentCount: '', facultyCount: '', labCount: '', vision: '', mission: '', peo: '', pso: '', po: '', quickFacts: '[]', milestones: '[]', coreValues: '[]', gallery: [], mou: [], mouCustomized: false, hod: { name: '', designation: '', image: '', message: '' } }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Department</button>
                                            </div>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {departments.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.heroImage} alt={item.name} style={{ width: '100%', height: '150px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.2rem' }}>{item.name}</h3>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>HOD: {item.hod?.name}</p>
                                                        <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                            <button onClick={() => startEditDepartment(item)} style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Edit</button>
                                                            <button
                                                                onClick={() => {
                                                                    const canonical = resolveCanonicalDepartmentSlug(item.slug || item.name);
                                                                    const matchedStatic = staticDepartments.find(d => resolveCanonicalDepartmentSlug(d.slug) === canonical);
                                                                    setSelectedDepartment(matchedStatic || { ...item, slug: canonical || item.slug });
                                                                    setDeptTab('gallery');
                                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                                }}
                                                                style={{ background: '#10b981', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}
                                                            >
                                                                Gallery / Photos
                                                            </button>
                                                            <button
                                                                onClick={() => {
                                                                    const canonical = resolveCanonicalDepartmentSlug(item.slug || item.name);
                                                                    const matchedStatic = staticDepartments.find(d => resolveCanonicalDepartmentSlug(d.slug) === canonical);
                                                                    setSelectedDepartment(matchedStatic || { ...item, slug: canonical || item.slug });
                                                                    setDeptTab('mou');
                                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                                }}
                                                                style={{ background: '#6366f1', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}
                                                            >
                                                                Industry Collaborations
                                                            </button>
                                                            <button onClick={() => handleGenericDelete(item._id, '/api/departments', setDepartments)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }



                            {/* RESOURCES TAB */}
                            {
                                activeTab === 'resources' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Resources</h2>
                                            <div style={{ display: 'flex', gap: '1rem' }}>
                                                <select
                                                    onChange={(e) => {
                                                        const cat = e.target.value;
                                                        // Trigger fetch with category filter (if backend supported it)
                                                        // For now, simpler to fetch all and filter client side or handle in future
                                                    }}
                                                    style={{ padding: '0.5rem', borderRadius: '5px' }}
                                                >
                                                    <option value="">All Categories</option>
                                                    <option value="Digital Library">Digital Library</option>
                                                    <option value="Regulations">Regulations</option>
                                                    <option value="Syllabus & Curriculum">Syllabus & Curriculum</option>
                                                    <option value="Statutory Bodies">Statutory Bodies</option>
                                                    <option value="Forms">Forms</option>
                                                    <option value="Academic Calendar">Academic Calendar</option>
                                                    <option value="Faculty Handbook">Faculty Handbook</option>
                                                    <option value="Student Handbook">Student Handbook</option>
                                                </select>
                                                <button onClick={() => { setEditingItem(null); setResourceForm({ title: '', category: 'Digital Library', description: '', fileUrl: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Resource</button>
                                            </div>
                                        </div>
                                        <div style={{ display: 'grid', gap: '1rem' }}>
                                            {resources.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
                                                            <h3 style={{ fontSize: '1.2rem', margin: 0 }}>{item.title}</h3>
                                                            <span style={{ fontSize: '0.8rem', background: 'var(--primary)', color: 'white', padding: '2px 8px', borderRadius: '4px' }}>{item.category}</span>
                                                        </div>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.description}</p>
                                                        {item.fileUrl && <a href={item.fileUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa', fontSize: '0.9rem', display: 'block', marginTop: '0.5rem' }}>View File/Link &rarr;</a>}
                                                    </div>
                                                    <div>{renderActionButtons(item, setResourceForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* PLACEMENT TAB */}
                            {
                                activeTab === 'placement' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Placement Partners</h2>
                                            <button onClick={() => { setEditingItem(null); setPlacementForm({ name: '', logo: '', row: 1 }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Partner</button>
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                                            {placements.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '150px' }}>
                                                    <div style={{ position: 'relative', width: '100%' }}>
                                                        <div style={{ position: 'absolute', top: '-5px', right: '-5px', background: item.row === 2 ? 'var(--primary)' : 'var(--secondary)', color: 'white', fontSize: '0.6rem', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold' }}>Row {item.row || 1}</div>
                                                    </div>
                                                    <img src={item.logo} alt={item.name} style={{ width: '80px', height: '80px', objectFit: 'contain', marginBottom: '0.5rem' }} />
                                                    <p style={{ fontWeight: '500', fontSize: '0.8rem', textAlign: 'center' }}>{item.name}</p>
                                                    <div style={{ marginTop: '0.5rem', width: '100%', display: 'flex', justifyContent: 'center' }}>{renderActionButtons(item, setPlacementForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* MOMENTS TAB */}
                            {
                                activeTab === 'moments' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Moments</h2>
                                            <button onClick={() => { setEditingItem(null); setMomentForm({ title: '', description: '', image: '', date: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Moment</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {moments.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.image} alt={item.title} style={{ width: '100%', height: '200px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.2rem', margin: '0 0 0.5rem 0' }}>{item.title}</h3>
                                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{new Date(item.date).toLocaleDateString()}</p>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.5rem 0' }}>{item.description}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setMomentForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* ADVICE TAB */}
                            {
                                activeTab === 'advice' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Student & Alumni Advice</h2>
                                            <button onClick={() => { setEditingItem(null); setAdviceForm({ name: '', role: '', message: '', image: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Advice</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {advice.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)', display: 'flex', gap: '1rem', alignItems: 'start' }}>
                                                    <img src={item.image || 'https://via.placeholder.com/60'} alt={item.name} style={{ width: '60px', height: '60px', borderRadius: '50%', objectFit: 'cover' }} />
                                                    <div style={{ flex: 1 }}>
                                                        <h3 style={{ fontSize: '1.1rem', margin: 0 }}>{item.name}</h3>
                                                        <p style={{ fontSize: '0.8rem', color: 'var(--primary)', marginBottom: '0.5rem' }}>{item.role}</p>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>"{item.message}"</p>
                                                        <div style={{ marginTop: '0.5rem' }}>{renderActionButtons(item, setAdviceForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* SPORTS TAB */}
                            {
                                activeTab === 'sports' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Sports Facilities</h2>
                                            <button onClick={() => { setEditingItem(null); setSportForm({ name: '', type: 'Outdoor', count: '', image: '', description: '', gallery: '[]' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Sport</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {sports.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.image} alt={item.name} style={{ width: '100%', height: '200px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                            <h3 style={{ fontSize: '1.2rem', margin: '0 0 0.5rem 0' }}>{item.name}</h3>
                                                            <span style={{ fontSize: '0.75rem', background: 'var(--secondary)', color: 'black', padding: '2px 8px', borderRadius: '12px', height: 'fit-content' }}>{item.type}</span>
                                                        </div>
                                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{item.count}</p>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0.5rem 0' }}>{item.description}</p>
                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-highlight)', marginBottom: '0.5rem' }}>
                                                            {item.gallery && item.gallery.length} Photos in Gallery
                                                        </div>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons({
                                                            ...item,
                                                            gallery: JSON.stringify(item.gallery ? item.gallery.map(url => ({ url })) : [])
                                                        }, setSportForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* GALLERY TAB */}
                            {
                                activeTab === 'gallery' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <h2>Gallery Events & Department Photos</h2>
                                            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                                <select
                                                    value={galleryDeptFilter}
                                                    onChange={(e) => setGalleryDeptFilter(e.target.value)}
                                                    className="custom-select"
                                                    style={{ padding: '0.5rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', border: '1px solid var(--glass-border)', color: 'var(--text-main)' }}
                                                >
                                                    <option value="all">All Photos (Campus + Departments)</option>
                                                    <option value="general">General Campus Only</option>
                                                    {staticDepartments.map(dept => (
                                                        <option key={dept.slug} value={dept.slug}>{dept.name}</option>
                                                    ))}
                                                </select>
                                                <button
                                                    onClick={() => {
                                                        const presetDept = (galleryDeptFilter !== 'all' && galleryDeptFilter !== 'general') ? galleryDeptFilter : '';
                                                        setEditingItem(null);
                                                        setGalleryEventForm({ eventName: '', date: '', image: '', photos: '[]', shortDescription: '', department: presetDept });
                                                        setShowModal(true);
                                                    }}
                                                    style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
                                                >
                                                    + Upload Photo(s)
                                                </button>
                                            </div>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {gallery
                                                .filter(item => {
                                                    if (galleryDeptFilter === 'all') return true;
                                                    if (galleryDeptFilter === 'general') return !item.department;
                                                    return resolveCanonicalDepartmentSlug(item.department) === resolveCanonicalDepartmentSlug(galleryDeptFilter);
                                                })
                                                .map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    {/* Cover Image from first photo */}
                                                    <div style={{ height: '200px', background: '#000', position: 'relative' }}>
                                                        {item.photos && item.photos.length > 0 ? (
                                                            <img src={item.photos[0].src} alt={item.eventName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                        ) : (
                                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#666' }}>No Photos</div>
                                                        )}
                                                        {item.department && (
                                                            <span style={{ position: 'absolute', top: '10px', left: '10px', padding: '3px 10px', borderRadius: '12px', background: 'rgba(15,23,42,0.85)', color: '#FCCA26', fontSize: '0.75rem', fontWeight: '700', border: '1px solid rgba(252,202,38,0.35)' }}>
                                                                {getDepartmentDisplayName(item.department)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div style={{ padding: '1rem' }}>
                                                        <h3 style={{ fontSize: '1.2rem', margin: '0 0 0.5rem 0' }}>{item.eventName}</h3>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                                                            {item.date ? new Date(item.date).toLocaleDateString() : 'No Date'} • {item.photos?.length || 0} Photos
                                                        </p>
                                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                            <button onClick={() => startEditGalleryEvent(item)} style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Edit</button>
                                                            <button onClick={() => handleGenericDelete(item._id, '/api/gallery-events', setGallery)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* VIDEO GALLERY TAB */}
                            {
                                activeTab === 'video-gallery' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Video Gallery</h2>
                                            <button onClick={() => { setEditingItem(null); setVideoForm({ title: '', url: '', thumbnail: '', category: 'General' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Video</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {videos.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)', padding: '1rem' }}>
                                                    <div style={{ fontWeight: 'bold', fontSize: '1.1rem', marginBottom: '0.5rem' }}>{item.title}</div>
                                                    <div style={{ wordBreak: 'break-all', color: 'var(--primary)', marginBottom: '0.5rem' }}>{item.url}</div>
                                                    <div>{renderActionButtons(item, setVideoForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* VIRTUAL TOUR TAB */}
                            {
                                activeTab === 'virtual-tour' && (
                                    <div>
                                        <div style={{ background: 'var(--bg-section)', padding: '2rem', borderRadius: '16px' }}>
                                            <h2>Virtual Tour Settings</h2>
                                            <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>Update the 360-degree virtual tour link shown on the website.</p>
                                            <div style={{ display: 'grid', gap: '1.2rem' }}>
                                                {renderInput('Tour URL (Iframe src)', 'tourUrl', virtualTour?.tourUrl || '', (e) => setVirtualTour({ ...virtualTour, tourUrl: e.target.value }))}
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                                    <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Description</label>
                                                    <textarea
                                                        value={virtualTour?.description || ''}
                                                        onChange={(e) => setVirtualTour({ ...virtualTour, description: e.target.value })}
                                                        style={{ width: '100%', padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', minHeight: '100px' }}
                                                    />
                                                </div>
                                                <button
                                                    onClick={async () => {
                                                        try {
                                                            const res = await fetch(`${API_BASE_URL}/api/virtual-tour`, {
                                                                method: 'POST',
                                                                headers: { 'Content-Type': 'application/json' },
                                                                body: JSON.stringify(virtualTour)
                                                            });
                                                            if (res.ok) alert('Virtual Tour Updated!');
                                                            else alert('Failed to update');
                                                        } catch (e) { alert('Error updating'); }
                                                    }}
                                                    className="btn btn-primary"
                                                    style={{ marginTop: '1rem' }}
                                                >
                                                    Save Settings
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )
                            }

                            {/* CLUBS & CELLS TAB */}
                            {activeTab === 'clubs-cells' && (() => {
                                const mergedClubs = mergeClubCellsWithDb(
                                    DEFAULT_CLUBS,
                                    clubsCells.filter(c => String(c.category || 'Club').toLowerCase() === 'club')
                                );
                                const mergedCells = mergeClubCellsWithDb(
                                    DEFAULT_CELLS,
                                    clubsCells.filter(c => String(c.category || '').toLowerCase() === 'cell')
                                );
                                const combinedList = clubsCellsFilter === 'Club'
                                    ? mergedClubs
                                    : clubsCellsFilter === 'Cell'
                                        ? mergedCells
                                        : [...mergedClubs, ...mergedCells];
                                const nssItem = mergedClubs.find(c => c.slug === 'nss' || String(c.name).toUpperCase() === 'NSS');

                                if (selectedClubCell) {
                                    const activeLogo = resolveClubCellLogos(selectedClubCell).primaryLogo;
                                    return (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.5rem', paddingBottom: '1rem', borderBottom: '1px solid var(--glass-border)' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedClubCell(null)}
                                                        style={{ background: 'var(--glass-highlight)', border: 'none', width: '40px', height: '40px', borderRadius: '50%', cursor: 'pointer', color: 'var(--text-main)', fontSize: '1.1rem' }}
                                                    >←</button>
                                                    <img src={activeLogo} alt={selectedClubCell.name} style={{ width: '52px', height: '52px', borderRadius: '50%', objectFit: 'contain', background: '#fff', padding: '4px' }} />
                                                    <div>
                                                        <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--secondary)', textTransform: 'uppercase' }}>{selectedClubCell.category || 'Club'}</div>
                                                        <h2 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--text-main)' }}>{selectedClubCell.name}</h2>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditClubCell(selectedClubCell)}
                                                        style={{ padding: '0.6rem 1rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--glass-highlight)', color: 'var(--text-main)', cursor: 'pointer', fontWeight: '600' }}
                                                    >
                                                        Edit Logo &amp; About
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setClubCellModalMode('event');
                                                            setEditingClubCellEvent(null);
                                                            setClubCellEventForm({ date: new Date().toISOString().split('T')[0], title: '', description: '', images: [] });
                                                            setShowModal(true);
                                                        }}
                                                        className="btn btn-primary"
                                                    >
                                                        + Add Event
                                                    </button>
                                                </div>
                                            </div>

                                            {selectedClubCell.description && (
                                                <div style={{ background: 'var(--bg-section)', padding: '1rem 1.25rem', borderRadius: '12px', border: '1px solid var(--glass-border)', marginBottom: '1.5rem', color: 'var(--text-muted)', lineHeight: '1.6', whiteSpace: 'pre-line' }}>
                                                    {selectedClubCell.description}
                                                </div>
                                            )}

                                            <h3 style={{ margin: '0 0 0.75rem 0', color: 'var(--text-highlight)' }}>
                                                Activities &amp; Highlights — Events Table
                                            </h3>
                                            <ClubCellEventsTable
                                                events={selectedClubCell.events || []}
                                                showEmptyTable
                                                emptyMessage={`No events added yet for ${selectedClubCell.name}. Click "+ Add Event" above to add Date, Event Name, and Images.`}
                                                renderActions={(ev, idx) => (
                                                    <div style={{ display: 'inline-flex', gap: '0.45rem' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setClubCellModalMode('event');
                                                                setEditingClubCellEvent({ ...ev, _idx: idx });
                                                                setClubCellEventForm({
                                                                    date: ev.date || '',
                                                                    title: ev.title || ev.eventName || '',
                                                                    description: ev.description || '',
                                                                    images: ev.resolvedImages || ev.images || []
                                                                });
                                                                setShowModal(true);
                                                            }}
                                                            style={{ padding: '0.35rem 0.7rem', borderRadius: '6px', background: '#2196F3', color: '#fff', border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600' }}
                                                        >Edit</button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteClubCellEvent(ev, idx)}
                                                            style={{ padding: '0.35rem 0.7rem', borderRadius: '6px', background: '#ff4444', color: '#fff', border: 'none', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600' }}
                                                        >Delete</button>
                                                    </div>
                                                )}
                                            />
                                        </div>
                                    );
                                }

                                return (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                                {['All', 'Club', 'Cell'].map(filterKey => (
                                                    <button
                                                        key={filterKey}
                                                        type="button"
                                                        onClick={() => setClubsCellsFilter(filterKey)}
                                                        style={{
                                                            padding: '0.5rem 1rem',
                                                            borderRadius: '20px',
                                                            border: '1px solid var(--glass-border)',
                                                            background: clubsCellsFilter === filterKey ? 'var(--primary)' : 'var(--bg-section)',
                                                            color: clubsCellsFilter === filterKey ? 'white' : 'var(--text-main)',
                                                            cursor: 'pointer',
                                                            fontWeight: '600'
                                                        }}
                                                    >
                                                        {filterKey === 'All' ? `All (${mergedClubs.length + mergedCells.length})` : filterKey === 'Club' ? `Clubs (${mergedClubs.length})` : `Cells (${mergedCells.length})`}
                                                    </button>
                                                ))}
                                                {nssItem && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedClubCell(nssItem)}
                                                        style={{
                                                            padding: '0.5rem 1rem',
                                                            borderRadius: '20px',
                                                            border: '1px solid rgba(252, 202, 38, 0.45)',
                                                            background: 'rgba(252, 202, 38, 0.14)',
                                                            color: '#FCCA26',
                                                            cursor: 'pointer',
                                                            fontWeight: '700'
                                                        }}
                                                    >
                                                        Manage NSS Events &amp; Logo
                                                    </button>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditingItem(null);
                                                    setClubCellModalMode('item');
                                                    setClubCellForm({
                                                        name: '', slug: '', category: clubsCellsFilter === 'Cell' ? 'Cell' : 'Club',
                                                        badge: '', tagline: '', logo: '', logos: [], description: '',
                                                        activitiesText: '', registrationLink: '', coordinator: '',
                                                        order: combinedList.length + 1
                                                    });
                                                    setShowModal(true);
                                                }}
                                                style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '6px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
                                            >
                                                + Add Club / Cell
                                            </button>
                                        </div>

                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: '1.25rem' }}>
                                            {combinedList.map((item, idx) => {
                                                const { primaryLogo, additionalLogos } = resolveClubCellLogos(item);
                                                const eventsCount = Array.isArray(item.events) ? item.events.length : 0;
                                                return (
                                                    <div key={item._id || item.slug || idx} style={{ background: 'var(--bg-section)', padding: '1.25rem', borderRadius: '14px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                                                            <img src={primaryLogo} alt={item.name} style={{ width: '56px', height: '56px', borderRadius: '50%', objectFit: 'contain', background: '#fff', padding: '4px', flexShrink: 0 }} />
                                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                                                                    <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '12px', background: item.category === 'Cell' ? 'rgba(99,102,241,0.2)' : 'rgba(16,185,129,0.2)', color: item.category === 'Cell' ? '#a5b4fc' : '#6ee7b7', fontWeight: '700' }}>
                                                                        {item.category || 'Club'}
                                                                    </span>
                                                                    <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(252,202,38,0.15)', color: '#FCCA26', fontWeight: '700' }}>
                                                                        {eventsCount} {eventsCount === 1 ? 'Event' : 'Events'}
                                                                    </span>
                                                                    {additionalLogos.length > 0 && (
                                                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>+{additionalLogos.length} logos</span>
                                                                    )}
                                                                </div>
                                                                <h3 style={{ margin: 0, fontSize: '1.08rem', color: 'var(--text-main)', lineHeight: '1.3' }}>{item.name}</h3>
                                                            </div>
                                                        </div>
                                                        {item.description && (
                                                            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: '1.5' }}>
                                                                {item.description}
                                                            </p>
                                                        )}
                                                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '0.6rem', borderTop: '1px solid var(--glass-border)' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => setSelectedClubCell(item)}
                                                                style={{ padding: '0.45rem 0.85rem', borderRadius: '6px', background: 'var(--primary)', color: 'white', border: 'none', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '600' }}
                                                            >
                                                                Manage Events ({eventsCount})
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditClubCell(item)}
                                                                style={{ padding: '0.45rem 0.85rem', borderRadius: '6px', background: '#2196F3', color: 'white', border: 'none', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '600' }}
                                                            >
                                                                Edit Logo / About
                                                            </button>
                                                            {item._id && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteClubCell(item)}
                                                                    style={{ padding: '0.45rem 0.85rem', borderRadius: '6px', background: '#ff4444', color: 'white', border: 'none', cursor: 'pointer', fontSize: '0.82rem', fontWeight: '600' }}
                                                                >
                                                                    Delete
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* PAGES TAB */}
                            {
                                activeTab === 'pages' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Dynamic Pages</h2>
                                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                <button
                                                    onClick={async () => {
                                                        const corePages = [
                                                            'hostel', 'sports', 'amenities', 'fest', 'cells',
                                                            'associations', 'clubs', 'wellness', 'cafeteria', 'food-court'
                                                        ];
                                                        let added = 0;
                                                        setLoading(true);
                                                        try {
                                                            const existingSlugs = pages.map(p => p.slug);
                                                            for (const slug of corePages) {
                                                                if (!existingSlugs.includes(slug)) {
                                                                    const res = await fetch(`${API_BASE_URL}/api/pages`, {
                                                                        method: 'POST',
                                                                        headers: { 'Content-Type': 'application/json' },
                                                                        body: JSON.stringify({
                                                                            title: slug.charAt(0).toUpperCase() + slug.slice(1).replace('-', ' '),
                                                                            slug: slug,
                                                                            subtitle: 'Manage Content Here',
                                                                            heroImage: '',
                                                                            content: 'Default Content',
                                                                            sections: []
                                                                        })
                                                                    });
                                                                    if (res.ok) added++;
                                                                }
                                                            }
                                                            if (added > 0) {
                                                                alert(`Added ${added} missing core pages.`);
                                                                fetchData('pages');
                                                            } else {
                                                                alert('All core pages already exist.');
                                                            }
                                                        } catch (e) { console.error(e); alert('Error syncing pages'); }
                                                        finally { setLoading(false); }
                                                    }}
                                                    style={{ background: '#4CAF50', color: 'white', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
                                                >
                                                    ↻ Sync Core Pages
                                                </button>
                                                <button onClick={() => { setEditingItem(null); setPageForm({ title: '', slug: '', subtitle: '', heroImage: '', content: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Page</button>
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                            {pages.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <div>
                                                        <h3 style={{ margin: 0 }}>{item.title}</h3>
                                                        <small style={{ color: 'var(--text-muted)' }}>/{item.slug}</small>
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                                                        <a href={`/page/${item.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-highlight)', fontSize: '0.9rem', textDecoration: 'underline' }}>View Page</a>
                                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                            <button onClick={() => startEditPage(item)} style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Edit</button>
                                                            <button onClick={() => handleGenericDelete(item._id, '/api/pages', setPages)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {
                                activeTab === 'research-items' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Research Items</h2>
                                            <button onClick={() => { setEditingItem(null); setResearchForm({ title: '', category: 'department-research', type: '', description: '', author: '', department: '', year: new Date().getFullYear().toString(), link: '', image: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Item</button>
                                        </div>
                                        <div style={{ display: 'grid', gap: '1rem' }}>
                                            {researchItems.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1rem', borderRadius: '12px', border: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <div>
                                                        <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{item.title}</h3>
                                                        <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                                                            <span style={{ background: 'rgba(255,255,255,0.1)', padding: '2px 8px', borderRadius: '4px' }}>{item.category}</span>
                                                            <span>{item.type}</span>
                                                            <span>{item.year}</span>
                                                        </div>
                                                    </div>
                                                    <div>{renderActionButtons(item, setResearchForm)}</div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }



                            {/* CAREERS TAB */}
                            {
                                activeTab === 'careers' && !showModal && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Career Opportunities</h2>
                                            <button onClick={() => {
                                                setEditingItem(null);
                                                setCareerForm({ title: '', department: '', location: '', type: 'Full-time', description: '', requirements: '', responsibilities: '', salary: '', status: 'Active', closingDate: '' });
                                                setShowModal(true);
                                            }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Career</button>
                                        </div>
                                        <div style={{ display: 'grid', gap: '1rem' }}>
                                            {careers.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '1rem' }}>
                                                        <div style={{ flex: 1 }}>
                                                            <h3 style={{ margin: 0, fontSize: '1.3rem', marginBottom: '0.5rem' }}>{item.title}</h3>
                                                            <div style={{ display: 'flex', gap: '1rem', fontSize: '0.9rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                                                                <span>🏢 {item.department}</span>
                                                                <span>📍 {item.location}</span>
                                                                <span>⏰ {item.type}</span>
                                                                <span style={{
                                                                    background: item.status === 'Active' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                                                                    color: item.status === 'Active' ? '#22c55e' : '#ef4444',
                                                                    padding: '2px 8px',
                                                                    borderRadius: '4px',
                                                                    fontWeight: '600'
                                                                }}>
                                                                    {item.status}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                            <button onClick={() => startEditCareer(item)} style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Edit</button>
                                                            <button onClick={() => handleGenericDelete(item._id, '/api/careers', setCareers)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                        </div>
                                                    </div>
                                                    <p style={{ color: 'var(--text-muted)', margin: '0.5rem 0', lineHeight: '1.6' }}>{item.description}</p>
                                                    <div style={{ marginTop: '1rem', display: 'flex', gap: '1rem', fontSize: '0.9rem' }}>
                                                        <span style={{ color: 'var(--text-highlight)', fontWeight: '600' }}>💰 {item.salary}</span>
                                                        {item.closingDate && (
                                                            <span style={{ color: 'var(--text-muted)' }}>
                                                                Closes: {new Date(item.closingDate).toLocaleDateString()}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* LIFE OF EASA TAB */}
                            {
                                activeTab === 'life-of-EASA' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Life at EASA</h2>
                                            <button onClick={() => { setEditingItem(null); setLifeOfEASAForm({ imageUrl: '', title: '', category: '', description: '' }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Item</button>
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                                            {lifeOfEASA.map(item => (
                                                <div key={item._id} style={{ background: 'var(--bg-section)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--glass-border)' }}>
                                                    <img src={item.imageUrl} alt={item.title} style={{ width: '100%', height: '200px', objectFit: 'cover' }} />
                                                    <div style={{ padding: '1rem' }}>
                                                        <span style={{ fontSize: '0.8rem', background: 'var(--primary)', color: 'white', padding: '2px 8px', borderRadius: '4px' }}>{item.category}</span>
                                                        <h3 style={{ fontSize: '1.2rem', margin: '0.5rem 0' }}>{item.title}</h3>
                                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.description}</p>
                                                        <div style={{ marginTop: '1rem' }}>{renderActionButtons(item, setLifeOfEASAForm)}</div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )
                            }

                            {/* MILESTONES TAB */}
                            {
                                activeTab === 'milestones' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <h2>Institute Milestones</h2>
                                            <button onClick={() => { setEditingItem(null); setMilestoneForm({ year: '', title: '', description: '', order: 0 }); setShowModal(true); }} style={{ background: 'white', color: 'black', padding: '0.5rem 1rem', borderRadius: '5px', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>+ Add Milestone</button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', color: 'var(--text-main)' }}>
                                                <thead>
                                                    <tr style={{ background: 'rgba(255,255,255,0.05)', textAlign: 'left' }}>
                                                        <th style={{ padding: '1rem' }}>Year</th>
                                                        <th style={{ padding: '1rem' }}>Title</th>
                                                        <th style={{ padding: '1rem' }}>Description</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {instituteMilestones.map(item => (
                                                        <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                            <td style={{ padding: '1rem' }}>{item.year}</td>
                                                            <td style={{ padding: '1rem', fontWeight: 'bold' }}>{item.title}</td>
                                                            <td style={{ padding: '1rem', color: 'var(--text-muted)' }}>{item.description}</td>
                                                            <td style={{ padding: '1rem' }}>{renderActionButtons(item, setMilestoneForm)}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }




                            {/* ALUMNI TAB */}
                            {
                                activeTab === 'alumni' && (
                                    <div>

                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Name</th>
                                                        <th style={{ padding: '1rem' }}>Batch</th>
                                                        <th style={{ padding: '1rem' }}>Dept</th>
                                                        <th style={{ padding: '1rem' }}>Job</th>
                                                        <th style={{ padding: '1rem' }}>Contact</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {alumni.map(item => (
                                                        <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                            <td style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                                <img src={item.photoUrl || 'https://via.placeholder.com/40'} alt="" style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover' }} />
                                                                {item.name}
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>{item.batch}</td>
                                                            <td style={{ padding: '1rem' }}>{item.department}</td>
                                                            <td style={{ padding: '1rem' }}>{item.currentJob}</td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <div style={{ fontSize: '0.8rem' }}>{item.email}</div>
                                                                <div style={{ fontSize: '0.8rem' }}>{item.phone}</div>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <select
                                                                    value={item.status}
                                                                    onChange={async (e) => {
                                                                        const newStatus = e.target.value;
                                                                        try {
                                                                            await fetch(`${API_BASE_URL}/api/alumni/${item._id}`, {
                                                                                method: 'PUT',
                                                                                headers: { 'Content-Type': 'application/json' },
                                                                                body: JSON.stringify({ status: newStatus })
                                                                            });
                                                                            fetchData('alumni');
                                                                        } catch (err) { console.error(err); }
                                                                    }}
                                                                    style={{ padding: '0.3rem', borderRadius: '4px' }}
                                                                >
                                                                    <option value="Pending">Pending</option>
                                                                    <option value="Approved">Approved</option>
                                                                    <option value="Rejected">Rejected</option>
                                                                </select>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <button onClick={() => handleGenericDelete(item._id, '/api/alumni', setAlumni)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* CERTIFICATE COLLECTION TAB */}
                            {
                                activeTab === 'certificates' && (
                                    <CertificateCollectionAdmin
                                        onAuthError={(status) => handleTokenExpiry(status === 401 ? 403 : status)}
                                    />
                                )
                            }

                            {/* GRIEVANCES TAB */}
                            {
                                activeTab === 'grievances' && (
                                    <div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <h2 style={{ marginBottom: '1.5rem' }}>Grievances / Feedback</h2>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ background: 'rgba(0,0,0,0.2)', textAlign: 'left' }}>
                                                        <th style={{ padding: '1rem' }}>Name</th>
                                                        <th style={{ padding: '1rem' }}>Type</th>
                                                        <th style={{ padding: '1rem' }}>Subject</th>
                                                        <th style={{ padding: '1rem' }}>Message</th>
                                                        <th style={{ padding: '1rem' }}>Contact</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {grievances.map(item => (
                                                        <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                            <td style={{ padding: '1rem' }}>
                                                                <div style={{ fontWeight: '700' }}>{item.name}</div>
                                                                {item.ticketId && <div style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--primary, #1B2A6B)', fontFamily: 'monospace' }}>🎫 {item.ticketId}</div>}
                                                                {item.rollNo && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Roll: {item.rollNo}</div>}
                                                                {item.wardName && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Ward: {item.wardName}</div>}
                                                                {item.employeeId && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Staff ID: {item.employeeId}</div>}
                                                                {item.department && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Dept: {item.department}</div>}
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <span style={{ fontSize: '0.78rem', background: '#1B2A6B', color: 'white', padding: '3px 8px', borderRadius: '4px', fontWeight: '700' }}>{item.type || 'General'}</span>
                                                                {item.category && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>{item.category}</div>}
                                                                {item.priority && item.priority !== 'Normal' && (
                                                                    <span style={{ fontSize: '0.7rem', background: '#ef4444', color: 'white', padding: '1px 5px', borderRadius: '3px', marginTop: '3px', display: 'inline-block' }}>{item.priority}</span>
                                                                )}
                                                            </td>
                                                            <td style={{ padding: '1rem', fontWeight: 'bold' }}>{item.subject}</td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <div style={{ maxWidth: '300px', fontSize: '0.9rem', color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>{item.message}</div>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <div style={{ fontSize: '0.8rem' }}>{item.email}</div>
                                                                <div style={{ fontSize: '0.8rem', fontWeight: '600' }}>{item.phone}</div>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <select
                                                                    value={item.status || 'Pending'}
                                                                    onChange={async (e) => {
                                                                        const newStatus = e.target.value;
                                                                        try {
                                                                            await fetch(`${API_BASE_URL}/api/grievances/${item._id}`, {
                                                                                method: 'PUT',
                                                                                headers: { 'Content-Type': 'application/json' },
                                                                                body: JSON.stringify({ status: newStatus })
                                                                            });
                                                                            fetchData('grievances');
                                                                        } catch (err) { console.error(err); }
                                                                    }}
                                                                    className="custom-select"
                                                                >
                                                                    <option value="Pending">Pending</option>
                                                                    <option value="Under Review">Under Review</option>
                                                                    <option value="Reviewed">Reviewed</option>
                                                                    <option value="Resolved">Resolved</option>
                                                                    <option value="Rejected">Rejected</option>
                                                                </select>
                                                            </td>
                                                            <td style={{ padding: '1rem' }}>
                                                                <button onClick={() => handleGenericDelete(item._id, '/api/grievances', setGrievances)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* ENQUIRIES TAB */}
                            {
                                activeTab === 'enquiries' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>General Enquiries</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {enquiries.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('general_enquiries', enquiries)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Name</th>
                                                        <th style={{ padding: '1rem' }}>Email</th>
                                                        <th style={{ padding: '1rem' }}>Phone</th>
                                                        <th style={{ padding: '1rem' }}>Message</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {enquiries.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No enquiries found.</td>
                                                        </tr>
                                                    ) : (
                                                        enquiries.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem', fontWeight: 'bold' }}>{item.name}</td>
                                                                <td style={{ padding: '1rem' }}>{item.email}</td>
                                                                <td style={{ padding: '1rem' }}>{item.phone}</td>
                                                                <td style={{ padding: '1rem', maxWidth: '300px' }}>{item.message}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'New'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/enquiry', item._id, e.target.value, setEnquiries)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: item.status === 'New' ? 'rgba(59, 130, 246, 0.2)' : 'var(--bg-section)', color: item.status === 'New' ? '#60a5fa' : 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="New">New</option>
                                                                        <option value="Contacted">Contacted</option>
                                                                        <option value="Resolved">Resolved</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/enquiry', setEnquiries)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* JOB APPLICATIONS TAB */}
                            {
                                activeTab === 'job-applications' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>Job & Faculty Applications</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {jobApplications.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('job_applications', jobApplications)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Candidate</th>
                                                        <th style={{ padding: '1rem' }}>Position & Dept</th>
                                                        <th style={{ padding: '1rem' }}>Qualification</th>
                                                        <th style={{ padding: '1rem' }}>Experience</th>
                                                        <th style={{ padding: '1rem' }}>Resume</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {jobApplications.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No job applications found.</td>
                                                        </tr>
                                                    ) : (
                                                        jobApplications.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontWeight: 'bold' }}>{item.name}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.email}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.phone}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontWeight: '600', color: 'var(--text-highlight)' }}>{item.position || item.jobTitle || 'Faculty'}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.department}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>{item.qualification}</td>
                                                                <td style={{ padding: '1rem' }}>{item.experience}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    {item.resumeUrl ? (
                                                                        <a href={item.resumeUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#38BDF8', fontWeight: 'bold', textDecoration: 'underline' }}>
                                                                            View Resume 📄
                                                                        </a>
                                                                    ) : (
                                                                        <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No File</span>
                                                                    )}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'Pending'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/job-applications', item._id, e.target.value, setJobApplications)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="Pending">Pending</option>
                                                                        <option value="Shortlisted">Shortlisted</option>
                                                                        <option value="Interviewed">Interviewed</option>
                                                                        <option value="Hired">Hired</option>
                                                                        <option value="Rejected">Rejected</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/job-applications', setJobApplications)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* COUNSELING TAB */}
                            {
                                activeTab === 'counseling' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>Career Counseling & Guidance (ASCEND)</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {counselingList.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('counseling_requests', counselingList)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Student / Applicant</th>
                                                        <th style={{ padding: '1rem' }}>Year & Branch</th>
                                                        <th style={{ padding: '1rem' }}>Service Requested</th>
                                                        <th style={{ padding: '1rem' }}>Preferred Slot</th>
                                                        <th style={{ padding: '1rem' }}>Message / Goals</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {counselingList.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No counseling requests found.</td>
                                                        </tr>
                                                    ) : (
                                                        counselingList.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontWeight: 'bold' }}>{item.name}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.email}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.phone}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>{item.currentYearBranch || 'N/A'}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <span style={{ padding: '4px 8px', borderRadius: '4px', background: 'rgba(56, 189, 248, 0.15)', color: '#38BDF8', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                                        {item.serviceType || 'General Career Guidance'}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', fontSize: '0.9rem' }}>{item.preferredSlot || 'Any Time'}</td>
                                                                <td style={{ padding: '1rem', maxWidth: '280px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>{item.message}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'Pending'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/counseling', item._id, e.target.value, setCounselingList)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="Pending">Pending</option>
                                                                        <option value="Contacted">Contacted</option>
                                                                        <option value="Scheduled">Scheduled</option>
                                                                        <option value="Completed">Completed</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/counseling', setCounselingList)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* STARTUP PITCHES TAB */}
                            {
                                activeTab === 'startup-pitches' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>Startup & Incubation Pitches (EDC)</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {startupPitches.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('startup_pitches', startupPitches)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Founder / Team</th>
                                                        <th style={{ padding: '1rem' }}>Startup Title</th>
                                                        <th style={{ padding: '1rem' }}>Category & Stage</th>
                                                        <th style={{ padding: '1rem' }}>Problem & Solution</th>
                                                        <th style={{ padding: '1rem' }}>Deck / Link</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {startupPitches.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No startup pitches found.</td>
                                                        </tr>
                                                    ) : (
                                                        startupPitches.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontWeight: 'bold' }}>{item.founderName}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.email}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.phone}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem', fontWeight: '600', color: 'var(--text-highlight)' }}>{item.startupTitle}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontSize: '0.9rem' }}>{item.category}</div>
                                                                    <span style={{ fontSize: '0.75rem', background: 'rgba(245, 158, 11, 0.2)', color: '#F59E0B', padding: '2px 6px', borderRadius: '4px', display: 'inline-block', marginTop: '4px' }}>
                                                                        {item.currentStage || 'Ideation'}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '1rem', maxWidth: '300px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>{item.problemSolution}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    {item.pitchDeckUrl ? (
                                                                        <a href={item.pitchDeckUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#38BDF8', fontWeight: 'bold', textDecoration: 'underline' }}>
                                                                            Pitch Deck 🔗
                                                                        </a>
                                                                    ) : (
                                                                        <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>No Link</span>
                                                                    )}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'Pending'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/startup-pitches', item._id, e.target.value, setStartupPitches)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="Pending">Pending</option>
                                                                        <option value="Under Review">Under Review</option>
                                                                        <option value="Shortlisted">Shortlisted</option>
                                                                        <option value="Approved">Approved</option>
                                                                        <option value="Rejected">Rejected</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/startup-pitches', setStartupPitches)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* PAC FEEDBACK TAB */}
                            {
                                activeTab === 'pac-feedback' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>Program Advisory Committee (PAC) Feedback</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {pacFeedbacks.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('pac_curriculum_feedback', pacFeedbacks)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Stakeholder</th>
                                                        <th style={{ padding: '1rem' }}>Category</th>
                                                        <th style={{ padding: '1rem' }}>Department & Year</th>
                                                        <th style={{ padding: '1rem' }}>Rating</th>
                                                        <th style={{ padding: '1rem' }}>Curriculum Suggestions</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {pacFeedbacks.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No PAC feedback found.</td>
                                                        </tr>
                                                    ) : (
                                                        pacFeedbacks.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontWeight: 'bold' }}>{item.name}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.email}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.phone}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <span style={{ padding: '4px 8px', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.15)', color: '#10B981', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                                        {item.stakeholderType || 'Industry Expert'}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div>{item.department}</div>
                                                                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.academicYear}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem', fontWeight: 'bold', color: '#F59E0B' }}>
                                                                    {'★'.repeat(item.rating || 5)} ({item.rating || 5}/5)
                                                                </td>
                                                                <td style={{ padding: '1rem', maxWidth: '300px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>{item.feedback}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'New'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/pac-feedback', item._id, e.target.value, setPacFeedbacks)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="New">New</option>
                                                                        <option value="Reviewed">Reviewed</option>
                                                                        <option value="Action Taken">Action Taken</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/pac-feedback', setPacFeedbacks)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* PARTNER CONNECT TAB */}
                            {
                                activeTab === 'partner-connect' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>SDG & Institutional Partner Connects</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {partnerConnects.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('sdg_partner_connects', partnerConnects)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1000px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date</th>
                                                        <th style={{ padding: '1rem' }}>Organization</th>
                                                        <th style={{ padding: '1rem' }}>Contact Person</th>
                                                        <th style={{ padding: '1rem' }}>Contact Details</th>
                                                        <th style={{ padding: '1rem' }}>Target SDG</th>
                                                        <th style={{ padding: '1rem' }}>Proposal Details</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {partnerConnects.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="8" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No partner requests found.</td>
                                                        </tr>
                                                    ) : (
                                                        partnerConnects.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.submittedAt ? new Date(item.submittedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem', fontWeight: 'bold', color: 'var(--text-highlight)' }}>{item.orgName}</td>
                                                                <td style={{ padding: '1rem', fontWeight: '600' }}>{item.contactPerson}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <div style={{ fontSize: '0.85rem' }}>{item.email}</div>
                                                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.phone}</div>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <span style={{ padding: '4px 8px', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.15)', color: '#10B981', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                                        {item.targetSdg}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '1rem', maxWidth: '300px', fontSize: '0.88rem', color: 'var(--text-muted)' }}>{item.proposalDetails}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <select
                                                                        value={item.status || 'New'}
                                                                        onChange={(e) => handleUpdateFormStatus('/api/partner-connect', item._id, e.target.value, setPartnerConnects)}
                                                                        style={{ padding: '0.4rem 0.8rem', borderRadius: '6px', background: 'var(--bg-section)', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}
                                                                    >
                                                                        <option value="New">New</option>
                                                                        <option value="Contacted">Contacted</option>
                                                                        <option value="In Discussion">In Discussion</option>
                                                                        <option value="Partnered">Partnered</option>
                                                                        <option value="Archived">Archived</option>
                                                                    </select>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/partner-connect', setPartnerConnects)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {/* NEWSLETTER SUBSCRIBERS TAB */}
                            {
                                activeTab === 'newsletter' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                                                <h2 style={{ margin: 0 }}>Newsletter Subscribers</h2>
                                                <span style={{ background: 'var(--primary)', color: 'white', padding: '2px 10px', borderRadius: '50px', fontSize: '0.85rem', fontWeight: 'bold' }}>
                                                    {newsletterSubscribers.length}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => exportTableToCsv('newsletter_subscribers', newsletterSubscribers)}
                                                className="btn btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                                            >
                                                Download CSV ⬇
                                            </button>
                                        </div>
                                        <div style={{ overflowX: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', maxWidth: '900px' }}>
                                                <thead>
                                                    <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                        <th style={{ padding: '1rem' }}>Date Subscribed</th>
                                                        <th style={{ padding: '1rem' }}>Subscriber Email</th>
                                                        <th style={{ padding: '1rem' }}>Status</th>
                                                        <th style={{ padding: '1rem' }}>Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {newsletterSubscribers.length === 0 ? (
                                                        <tr>
                                                            <td colSpan="4" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>No subscribers found.</td>
                                                        </tr>
                                                    ) : (
                                                        newsletterSubscribers.map(item => (
                                                            <tr key={item._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                                    {item.subscribedAt ? new Date(item.subscribedAt).toLocaleDateString() : 'N/A'}
                                                                </td>
                                                                <td style={{ padding: '1rem', fontWeight: 'bold' }}>{item.email}</td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <span style={{ padding: '4px 10px', borderRadius: '50px', background: item.status === 'Active' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(239, 68, 68, 0.2)', color: item.status === 'Active' ? '#22c55e' : '#ef4444', fontSize: '0.8rem', fontWeight: 'bold' }}>
                                                                        {item.status || 'Active'}
                                                                    </span>
                                                                </td>
                                                                <td style={{ padding: '1rem' }}>
                                                                    <button onClick={() => handleGenericDelete(item._id, '/api/newsletter', setNewsletterSubscribers)} style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.8rem', borderRadius: '5px', cursor: 'pointer' }}>Delete</button>
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )
                            }

                            {
                                activeTab === 'institution' && renderSingletonForm(institution, setInstitution, '/api/institution', [
                                    { key: 'title', label: 'Page Title' },
                                    { key: 'subtitle', label: 'Header Subtitle' },
                                    { key: 'heroImage', label: 'Hero Image', type: 'image' },
                                    { key: 'content', label: 'General Content', type: 'textarea' },
                                    { key: 'history', label: 'History Content', type: 'textarea' },
                                    { key: 'legacy', label: 'Legacy Content', type: 'textarea' }
                                ])
                            }

                            {
                                activeTab === 'infrastructure' && renderSingletonForm(infrastructure, setInfrastructure, '/api/infrastructure', [
                                    { key: 'title', label: 'Page Title' },
                                    { key: 'subtitle', label: 'Header Subtitle' },
                                    { key: 'heroImage', label: 'Hero Image', type: 'image' },
                                    { key: 'description', label: 'Main Description', type: 'textarea' },
                                ])
                            }

                            {
                                activeTab === 'sustainability' && renderSingletonForm(sustainability, setSustainability, '/api/sustainability', [
                                    { key: 'title', label: 'Page Title' },
                                    { key: 'subtitle', label: 'Header Subtitle' },
                                    { key: 'heroImage', label: 'Hero Image', type: 'image' },
                                    { key: 'description', label: 'Main Description', type: 'textarea' },
                                ])
                            }

                            {/* SDG GOALS & IMAGES MANAGEMENT TAB */}
                            {
                                activeTab === 'sdgs' && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', flexWrap: 'wrap', gap: '1rem' }}>
                                            <div>
                                                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                    <span>🌿</span> SDG Goals & Images Management
                                                </h2>
                                                <p style={{ margin: '0.4rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                                                    Manage photos, UN icons, and initiatives for the 17 UN Sustainable Development Goals and campus eco-projects. Changes are live on the <code>/sdgs</code> page.
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    setEditingItem(null);
                                                    setSdgForm({
                                                        goalNumber: `SDG ${String((sdgs.filter(s => s.category !== 'initiative').length + 1)).padStart(2, '0')}`,
                                                        title: '',
                                                        subTitle: '',
                                                        color: '#10B981',
                                                        bgLight: 'rgba(16, 185, 129, 0.08)',
                                                        icon: 'https://sdgs.un.org/sites/default/files/goals/E_SDG_Icons-01.jpg',
                                                        image: '',
                                                        policies: 0,
                                                        mediaCoverage: 0,
                                                        events: 0,
                                                        description: '',
                                                        initiatives: '',
                                                        metricValue: '',
                                                        metricLabel: '',
                                                        category: 'goal',
                                                        order: sdgs.length + 1
                                                    });
                                                    setShowModal(true);
                                                }}
                                                style={{
                                                    background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                                                    color: '#fff',
                                                    padding: '0.65rem 1.4rem',
                                                    borderRadius: '8px',
                                                    border: 'none',
                                                    cursor: 'pointer',
                                                    fontWeight: 'bold',
                                                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '0.5rem'
                                                }}
                                            >
                                                <span>➕</span> Add SDG Goal / Image
                                            </button>
                                        </div>

                                        {/* Category Filter Pills */}
                                        <div style={{ display: 'flex', gap: '0.6rem', marginBottom: '1.8rem', flexWrap: 'wrap' }}>
                                            {[
                                                { id: 'all', label: `All Items (${sdgs.length})` },
                                                { id: 'goal', label: `17 UN Goals (${sdgs.filter(s => !s.category || s.category === 'goal').length})` },
                                                { id: 'initiative', label: `Eco Initiatives (${sdgs.filter(s => s.category === 'initiative').length})` }
                                            ].map(pill => (
                                                <button
                                                    key={pill.id}
                                                    onClick={() => setSdgFilter(pill.id)}
                                                    style={{
                                                        padding: '0.45rem 1rem',
                                                        borderRadius: '20px',
                                                        fontSize: '0.85rem',
                                                        fontWeight: '700',
                                                        border: sdgFilter === pill.id ? '1px solid #10B981' : '1px solid var(--glass-border)',
                                                        background: sdgFilter === pill.id ? 'rgba(16, 185, 129, 0.2)' : 'var(--bg-section)',
                                                        color: sdgFilter === pill.id ? '#10B981' : 'var(--text-main)',
                                                        cursor: 'pointer',
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                >
                                                    {pill.label}
                                                </button>
                                            ))}
                                        </div>

                                        {/* Cards Grid */}
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.5rem' }}>
                                            {sdgs
                                                .filter(item => sdgFilter === 'all' || (sdgFilter === 'goal' && (!item.category || item.category === 'goal')) || (sdgFilter === 'initiative' && item.category === 'initiative'))
                                                .map(item => (
                                                    <div
                                                        key={item._id || item.id}
                                                        style={{
                                                            background: 'var(--bg-section)',
                                                            borderRadius: '16px',
                                                            overflow: 'hidden',
                                                            border: '1px solid var(--glass-border)',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            boxShadow: '0 8px 24px rgba(0,0,0,0.12)'
                                                        }}
                                                    >
                                                        {/* Image Preview with Badges */}
                                                        <div style={{ position: 'relative', height: '200px', background: '#000', overflow: 'hidden' }}>
                                                            {item.image ? (
                                                                <img
                                                                    src={item.image}
                                                                    alt={item.title}
                                                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                                />
                                                            ) : (
                                                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>
                                                                    No Image Uploaded
                                                                </div>
                                                            )}

                                                            {/* Top Goal Number Pill */}
                                                            <div style={{
                                                                position: 'absolute',
                                                                top: '0.8rem',
                                                                left: '0.8rem',
                                                                padding: '0.3rem 0.8rem',
                                                                borderRadius: '50px',
                                                                background: item.color || '#10B981',
                                                                color: '#fff',
                                                                fontWeight: '800',
                                                                fontSize: '0.78rem',
                                                                letterSpacing: '0.5px',
                                                                boxShadow: '0 4px 10px rgba(0,0,0,0.3)'
                                                            }}>
                                                                {item.goalNumber || 'SDG'}
                                                            </div>

                                                            {/* Corner Icon Thumbnail */}
                                                            {item.icon && (
                                                                <div style={{
                                                                    position: 'absolute',
                                                                    bottom: '0.8rem',
                                                                    right: '0.8rem',
                                                                    width: '42px',
                                                                    height: '42px',
                                                                    borderRadius: '8px',
                                                                    overflow: 'hidden',
                                                                    border: '2px solid rgba(255,255,255,0.9)',
                                                                    boxShadow: '0 4px 10px rgba(0,0,0,0.4)',
                                                                    background: '#fff'
                                                                }}>
                                                                    <img src={item.icon} alt="Icon" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                                </div>
                                                            )}

                                                            {/* Category Badge */}
                                                            <div style={{
                                                                position: 'absolute',
                                                                top: '0.8rem',
                                                                right: '0.8rem',
                                                                padding: '0.25rem 0.6rem',
                                                                borderRadius: '6px',
                                                                background: 'rgba(0,0,0,0.65)',
                                                                color: '#fff',
                                                                fontSize: '0.7rem',
                                                                fontWeight: '700',
                                                                textTransform: 'uppercase'
                                                            }}>
                                                                {item.category || 'goal'}
                                                            </div>
                                                        </div>

                                                        {/* Card Body */}
                                                        <div style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', flex: 1, gap: '0.8rem' }}>
                                                            <div>
                                                                <h3 style={{ margin: '0 0 0.3rem', fontSize: '1.2rem', color: 'var(--text-main)' }}>
                                                                    {item.title}
                                                                </h3>
                                                                {item.subTitle && (
                                                                    <div style={{ fontSize: '0.85rem', color: item.color || 'var(--primary)', fontWeight: '700' }}>
                                                                        {item.subTitle}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Impact Metric & Stats Bar */}
                                                            <div style={{
                                                                display: 'flex',
                                                                justifyContent: 'space-between',
                                                                alignItems: 'center',
                                                                padding: '0.6rem 0.8rem',
                                                                background: 'rgba(255,255,255,0.03)',
                                                                borderRadius: '10px',
                                                                border: '1px solid var(--glass-border)',
                                                                fontSize: '0.78rem'
                                                            }}>
                                                                <div>
                                                                    <span style={{ fontWeight: '800', color: item.color || '#10B981', fontSize: '1rem' }}>
                                                                        {item.metric?.value || item.metricValue || '100%'}
                                                                    </span>
                                                                    <span style={{ marginLeft: '0.4rem', color: 'var(--text-muted)' }}>
                                                                        {item.metric?.label || item.metricLabel || ''}
                                                                    </span>
                                                                </div>
                                                                <div style={{ display: 'flex', gap: '0.6rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                                                                    <span>{item.policies || 0} Policies</span>
                                                                    <span>•</span>
                                                                    <span>{item.events || 0} Events</span>
                                                                </div>
                                                            </div>

                                                            {item.description && (
                                                                <p style={{
                                                                    fontSize: '0.82rem',
                                                                    color: 'var(--text-muted)',
                                                                    margin: 0,
                                                                    lineHeight: 1.5,
                                                                    display: '-webkit-box',
                                                                    WebkitLineClamp: 2,
                                                                    WebkitBoxOrient: 'vertical',
                                                                    overflow: 'hidden'
                                                                }}>
                                                                    {item.description}
                                                                </p>
                                                            )}

                                                            {/* Direct Quick Update Image */}
                                                            <div style={{
                                                                marginTop: 'auto',
                                                                paddingTop: '0.8rem',
                                                                borderTop: '1px solid var(--glass-border)'
                                                            }}>
                                                                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block', fontWeight: '700' }}>
                                                                    ⚡ Quick Replace Card Photo:
                                                                </label>
                                                                <ImageUpload
                                                                    value={item.image}
                                                                    onUpload={(url) => handleQuickImageUpdate(item, url)}
                                                                    placeholder="Click or Drop New Image to Update"
                                                                />
                                                            </div>

                                                            {/* Action Buttons */}
                                                            <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
                                                                <button
                                                                    onClick={() => handleSdgEdit(item)}
                                                                    style={{
                                                                        flex: 1,
                                                                        background: '#2563EB',
                                                                        color: '#fff',
                                                                        border: 'none',
                                                                        padding: '0.55rem',
                                                                        borderRadius: '8px',
                                                                        cursor: 'pointer',
                                                                        fontWeight: '700',
                                                                        fontSize: '0.85rem'
                                                                    }}
                                                                >
                                                                    ✏️ Edit Details
                                                                </button>
                                                                <button
                                                                    onClick={() => handleGenericDelete(item._id, '/api/sdgs', setSdgs)}
                                                                    style={{
                                                                        background: 'rgba(239, 68, 68, 0.15)',
                                                                        color: '#EF4444',
                                                                        border: '1px solid rgba(239, 68, 68, 0.3)',
                                                                        padding: '0.55rem 0.9rem',
                                                                        borderRadius: '8px',
                                                                        cursor: 'pointer',
                                                                        fontWeight: '700',
                                                                        fontSize: '0.85rem'
                                                                    }}
                                                                >
                                                                    🗑️ Delete
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                )
                            }

                            {
                                activeTab === 'community-outreach' && renderSingletonForm(communityOutreach, setCommunityOutreach, '/api/community-outreach', [
                                    { key: 'title', label: 'Page Title' },
                                    { key: 'subtitle', label: 'Header Subtitle' },
                                    { key: 'heroImage', label: 'Hero Image', type: 'image' },
                                    { key: 'description', label: 'Main Description', type: 'textarea' },
                                ])
                            }

                            {/* PLACEMENT PAGE TAB */}
                            {activeTab === 'placement-page' && placementData && (
                                <form onSubmit={handlePlacementSubmit} style={{ maxWidth: '900px', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                                    <div className="glass-card">
                                        <h3>Hero & Overview</h3>
                                        <ImageUpload value={placementData.heroImage} onUpload={(url) => setPlacementData({ ...placementData, heroImage: url })} />
                                        <div style={{ marginTop: '1rem' }}></div>
                                        {renderInput('Page Title', 'name', placementData.name, (e) => setPlacementData({ ...placementData, name: e.target.value }))}
                                        {renderInput('Vision', 'vision', placementData.vision, (e) => setPlacementData({ ...placementData, vision: e.target.value }))}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '1rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Overview</label>
                                            <textarea
                                                value={placementData.overview}
                                                onChange={(e) => setPlacementData({ ...placementData, overview: e.target.value })}
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', minHeight: '100px' }}
                                            />
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '1rem' }}>
                                            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Mission (One per line)</label>
                                            <textarea
                                                value={Array.isArray(placementData.mission) ? placementData.mission.join('\n') : placementData.mission}
                                                onChange={(e) => setPlacementData({ ...placementData, mission: e.target.value.split('\n') })}
                                                style={{ padding: '0.8rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)', minHeight: '100px' }}
                                            />
                                        </div>
                                    </div>

                                    <div className="glass-card">
                                        <h3>Contact Info</h3>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                            {renderInput('Contact Name', 'c_name', placementData.contact?.name, (e) => setPlacementData({ ...placementData, contact: { ...placementData.contact, name: e.target.value } }))}
                                            {renderInput('Designation', 'c_desig', placementData.contact?.designation, (e) => setPlacementData({ ...placementData, contact: { ...placementData.contact, designation: e.target.value } }))}
                                            {renderInput('Email', 'c_email', placementData.contact?.email, (e) => setPlacementData({ ...placementData, contact: { ...placementData.contact, email: e.target.value } }))}
                                            {renderInput('Phone', 'c_phone', placementData.contact?.phone, (e) => setPlacementData({ ...placementData, contact: { ...placementData.contact, phone: e.target.value } }))}
                                        </div>
                                        {renderInput('Address', 'c_addr', placementData.contact?.address, (e) => setPlacementData({ ...placementData, contact: { ...placementData.contact, address: e.target.value } }))}
                                    </div>

                                    <div className="glass-card">
                                        <h3>Recruiters (Logos)</h3>
                                        <DynamicJsonBuilder
                                            label="Recruiters List"
                                            value={JSON.stringify(placementData.recruiters || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, recruiters: JSON.parse(val) })}
                                            fields={[
                                                { key: 'name', label: 'Company Name' },
                                                { key: 'logo', label: 'Logo', type: 'image' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Statistics & Charts</h3>
                                        <DynamicJsonBuilder
                                            label="Placement Stats"
                                            value={JSON.stringify(placementData.stats || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, stats: JSON.parse(val) })}
                                            fields={[
                                                { key: 'label', label: 'Label' },
                                                { key: 'value', label: 'Value' },
                                                { key: 'icon', label: 'Icon (e.g. FaRocket)' }
                                            ]}
                                        />
                                        <div style={{ marginTop: '1rem' }}></div>
                                        <DynamicJsonBuilder
                                            label="Branch-wise Data"
                                            value={JSON.stringify(placementData.branchData || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, branchData: JSON.parse(val) })}
                                            fields={[
                                                { key: 'branch', label: 'Branch' },
                                                { key: 'placed', label: 'Placed %' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Programs & Internships</h3>
                                        <DynamicJsonBuilder
                                            label="Training Programs"
                                            value={JSON.stringify(placementData.trainingPrograms || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, trainingPrograms: JSON.parse(val) })}
                                            fields={[
                                                { key: 'title', label: 'Title' },
                                                { key: 'desc', label: 'Description' }
                                            ]}
                                        />
                                        <div style={{ marginTop: '1rem' }}></div>
                                        <DynamicJsonBuilder
                                            label="Internships"
                                            value={JSON.stringify(placementData.internships || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, internships: JSON.parse(val) })}
                                            fields={[
                                                { key: 'company', label: 'Company' },
                                                { key: 'role', label: 'Role' },
                                                { key: 'stipend', label: 'Stipend' },
                                                { key: 'duration', label: 'Duration' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Testimonials</h3>
                                        <DynamicJsonBuilder
                                            label="Student Testimonials"
                                            value={JSON.stringify(placementData.testimonials || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, testimonials: JSON.parse(val) })}
                                            fields={[
                                                { key: 'name', label: 'Student Name' },
                                                { key: 'branch', label: 'Branch' },
                                                { key: 'company', label: 'Placed In' },
                                                { key: 'text', label: 'Testimonial' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Placement Process</h3>
                                        <DynamicJsonBuilder
                                            label="Process Steps"
                                            value={JSON.stringify(placementData.process || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, process: JSON.parse(val) })}
                                            fields={[
                                                { key: 'step', label: 'Step Number' },
                                                { key: 'title', label: 'Title' },
                                                { key: 'desc', label: 'Description' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Gallery</h3>
                                        <DynamicJsonBuilder
                                            label="Gallery Images"
                                            value={JSON.stringify((placementData.gallery || []).map(img => ({ url: img })))}
                                            onChange={(val) => setPlacementData({ ...placementData, gallery: JSON.parse(val).map(item => item.url) })}
                                            fields={[
                                                { key: 'url', label: 'Image', type: 'image' }
                                            ]}
                                        />
                                    </div>

                                    <div className="glass-card">
                                        <h3>Downloads</h3>
                                        <DynamicJsonBuilder
                                            label="Downloadable Files"
                                            value={JSON.stringify(placementData.downloads || [])}
                                            onChange={(val) => setPlacementData({ ...placementData, downloads: JSON.parse(val) })}
                                            fields={[
                                                { key: 'title', label: 'File Title' },
                                                { key: 'size', label: 'Size (e.g. 2MB)' },
                                                { key: 'fileType', label: 'Type (e.g. PDF)' },
                                                { key: 'fileUrl', label: 'PDF File', type: 'file' }
                                            ]}
                                        />
                                    </div>

                                    <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>Save Placement Page</button>
                                </form>
                            )
                            }

                            {/* USER MANAGEMENT TAB */}
                            {
                                activeTab === 'users' && (() => {
                                    const filteredUsers = filterUsersList(users, {
                                        search: userSearch,
                                        roleFilter: userRoleFilter
                                    });
                                    const currentIdentity = getCurrentAdminIdentity();
                                    const bulkTargetCount = getBulkTargetUsers(users, {
                                        scope: bulkPasswordForm.scope,
                                        role: bulkPasswordForm.role,
                                        selectedIds: selectedUserIds,
                                        excludeCurrentUser: bulkPasswordForm.excludeCurrentUser,
                                        currentIdentity
                                    }).length;
                                    const allFilteredSelected = filteredUsers.length > 0 && filteredUsers.every(u => selectedUserIds.includes(u._id));

                                    return (
                                        <div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                                                <div>
                                                    <h2 style={{ margin: 0 }}>User &amp; Password Management</h2>
                                                    <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                                        Update passwords for individual logins or assign a default password across all / selected accounts.
                                                    </p>
                                                </div>
                                                <button
                                                    onClick={() => {
                                                        setEditingItem(null);
                                                        setShowUserFormPassword(false);
                                                        setUserForm({ username: '', email: '', name: '', department: '', password: '', role: 'admin', isApproved: true });
                                                        setShowModal(true);
                                                    }}
                                                    className="btn btn-primary"
                                                >
                                                    + Add User
                                                </button>
                                            </div>

                                            {/* ADMIN DEFAULT PASSWORD ASSIGNMENT PANEL */}
                                            <form
                                                onSubmit={handleBulkPasswordAssign}
                                                style={{
                                                    marginBottom: '1.5rem',
                                                    padding: '1.25rem',
                                                    borderRadius: '12px',
                                                    border: '1px solid var(--glass-border)',
                                                    background: 'rgba(255, 255, 255, 0.04)',
                                                    display: 'grid',
                                                    gap: '1rem'
                                                }}
                                            >
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                                    <div>
                                                        <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-main)' }}>
                                                            Assign Default Password for Logins (Admin Only)
                                                        </h3>
                                                        <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                                            Assign your chosen default password across every login, a role group, or checked accounts below.
                                                        </p>
                                                    </div>
                                                    <span style={{
                                                        padding: '0.35rem 0.75rem',
                                                        borderRadius: '999px',
                                                        fontSize: '0.8rem',
                                                        fontWeight: 600,
                                                        background: 'rgba(59, 130, 246, 0.18)',
                                                        color: '#93c5fd'
                                                    }}>
                                                        Target: {bulkTargetCount} of {users.length} account(s)
                                                    </span>
                                                </div>

                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.9rem', alignItems: 'end' }}>
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                        <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Apply To</label>
                                                        <select
                                                            className="custom-select"
                                                            value={bulkPasswordForm.scope}
                                                            onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, scope: e.target.value })}
                                                            style={{ padding: '0.7rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                        >
                                                            <option value="all">All Logins (Every User)</option>
                                                            <option value="role">Specific Role</option>
                                                            <option value="selected">Selected Users ({selectedUserIds.length} checked)</option>
                                                        </select>
                                                    </div>

                                                    {bulkPasswordForm.scope === 'role' && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                            <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Target Role</label>
                                                            <select
                                                                className="custom-select"
                                                                value={bulkPasswordForm.role}
                                                                onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, role: e.target.value })}
                                                                style={{ padding: '0.7rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                            >
                                                                {USER_ROLE_OPTIONS.map(opt => (
                                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                                ))}
                                                            </select>
                                                        </div>
                                                    )}

                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                        <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Default Password (Min 4 Characters)</label>
                                                        <div style={{ display: 'flex', gap: '0.45rem' }}>
                                                            <input
                                                                type={showBulkPassword ? 'text' : 'password'}
                                                                value={bulkPasswordForm.password}
                                                                onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, password: e.target.value })}
                                                                placeholder="Enter default password to assign"
                                                                minLength={4}
                                                                required
                                                                style={{
                                                                    flex: 1,
                                                                    padding: '0.7rem',
                                                                    borderRadius: '8px',
                                                                    border: '1px solid var(--glass-border)',
                                                                    background: 'var(--bg-section)',
                                                                    color: 'var(--text-main)',
                                                                    outline: 'none'
                                                                }}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowBulkPassword(prev => !prev)}
                                                                style={{
                                                                    padding: '0 0.8rem',
                                                                    borderRadius: '8px',
                                                                    border: '1px solid var(--glass-border)',
                                                                    background: 'var(--bg-section)',
                                                                    color: 'var(--text-main)',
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
                                                        disabled={bulkPasswordSaving || bulkTargetCount === 0}
                                                        style={{ padding: '0.75rem 1.1rem', opacity: (bulkPasswordSaving || bulkTargetCount === 0) ? 0.65 : 1 }}
                                                    >
                                                        {bulkPasswordSaving ? 'Updating...' : `Assign Default Password (${bulkTargetCount})`}
                                                    </button>
                                                </div>

                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={bulkPasswordForm.excludeCurrentUser}
                                                        onChange={e => setBulkPasswordForm({ ...bulkPasswordForm, excludeCurrentUser: e.target.checked })}
                                                    />
                                                    Keep my currently logged-in account password unchanged
                                                </label>
                                            </form>

                                            {/* SEARCH & ROLE FILTER */}
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '1rem' }}>
                                                <input
                                                    type="text"
                                                    value={userSearch}
                                                    onChange={e => setUserSearch(e.target.value)}
                                                    placeholder="Search username, name, email, department..."
                                                    style={{
                                                        flex: '1 1 240px',
                                                        padding: '0.65rem 0.9rem',
                                                        borderRadius: '8px',
                                                        border: '1px solid var(--glass-border)',
                                                        background: 'var(--bg-section)',
                                                        color: 'var(--text-main)',
                                                        outline: 'none'
                                                    }}
                                                />
                                                <select
                                                    className="custom-select"
                                                    value={userRoleFilter}
                                                    onChange={e => setUserRoleFilter(e.target.value)}
                                                    style={{ padding: '0.65rem 0.9rem', borderRadius: '8px', border: '1px solid var(--glass-border)', background: 'var(--bg-section)', color: 'var(--text-main)' }}
                                                >
                                                    <option value="all">All Roles ({users.length})</option>
                                                    {USER_ROLE_OPTIONS.map(opt => (
                                                        <option key={opt.value} value={opt.value}>
                                                            {opt.label} ({users.filter(u => u.role === opt.value).length})
                                                        </option>
                                                    ))}
                                                </select>
                                                {selectedUserIds.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedUserIds([])}
                                                        style={{
                                                            padding: '0.55rem 0.85rem',
                                                            borderRadius: '8px',
                                                            border: '1px solid var(--glass-border)',
                                                            background: 'transparent',
                                                            color: 'var(--text-muted)',
                                                            cursor: 'pointer'
                                                        }}
                                                    >
                                                        Clear Selection ({selectedUserIds.length})
                                                    </button>
                                                )}
                                            </div>

                                            <div style={{ overflowX: 'auto' }}>
                                                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                                    <thead>
                                                        <tr style={{ textAlign: 'left', background: 'rgba(0,0,0,0.2)' }}>
                                                            <th style={{ padding: '0.85rem', width: '40px' }}>
                                                                <input
                                                                    type="checkbox"
                                                                    aria-label="Select all filtered users"
                                                                    checked={allFilteredSelected}
                                                                    onChange={(e) => {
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
                                                            <th style={{ padding: '0.85rem' }}>Username</th>
                                                            <th style={{ padding: '0.85rem' }}>Name / Email</th>
                                                            <th style={{ padding: '0.85rem' }}>Role</th>
                                                            <th style={{ padding: '0.85rem' }}>Department</th>
                                                            <th style={{ padding: '0.85rem' }}>Status</th>
                                                            <th style={{ padding: '0.85rem' }}>Actions</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {filteredUsers.length === 0 ? (
                                                            <tr>
                                                                <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                                    No matching users found.
                                                                </td>
                                                            </tr>
                                                        ) : (
                                                            filteredUsers.map(user => (
                                                                <tr key={user._id} style={{ borderBottom: '1px solid var(--glass-border)' }}>
                                                                    <td style={{ padding: '0.85rem' }}>
                                                                        <input
                                                                            type="checkbox"
                                                                            aria-label={`Select user ${user.username}`}
                                                                            checked={selectedUserIds.includes(user._id)}
                                                                            onChange={(e) => {
                                                                                setSelectedUserIds(prev => e.target.checked
                                                                                    ? [...prev, user._id]
                                                                                    : prev.filter(id => id !== user._id)
                                                                                );
                                                                            }}
                                                                        />
                                                                    </td>
                                                                    <td style={{ padding: '0.85rem', fontWeight: 600 }}>
                                                                        <div>{user.username}</div>
                                                                        {user.passwordUpdatedByAdmin && (
                                                                            <span style={{ fontSize: '0.72rem', color: '#4ade80' }}>
                                                                                Admin password set
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td style={{ padding: '0.85rem', fontSize: '0.88rem' }}>
                                                                        <div>{user.name || '-'}</div>
                                                                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{user.email || '-'}</div>
                                                                    </td>
                                                                    <td style={{ padding: '0.85rem' }}>
                                                                        <span style={{
                                                                            padding: '4px 8px', borderRadius: '4px', fontSize: '0.78rem',
                                                                            background: (user.role === 'superadmin' || user.role === 'admin') ? 'var(--primary)' : 'var(--glass-highlight)',
                                                                            color: 'white',
                                                                            textTransform: 'uppercase'
                                                                        }}>
                                                                            {user.role}
                                                                        </span>
                                                                    </td>
                                                                    <td style={{ padding: '0.85rem', fontSize: '0.88rem' }}>{user.department || '-'}</td>
                                                                    <td style={{ padding: '0.85rem' }}>
                                                                        <span style={{
                                                                            padding: '3px 8px',
                                                                            borderRadius: '999px',
                                                                            fontSize: '0.75rem',
                                                                            background: user.isApproved !== false ? 'rgba(34, 197, 94, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                                                            color: user.isApproved !== false ? '#4ade80' : '#fbbf24'
                                                                        }}>
                                                                            {user.isApproved !== false ? 'Approved' : 'Pending'}
                                                                        </span>
                                                                    </td>
                                                                    <td style={{ padding: '0.85rem' }}>
                                                                        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setPasswordModalUser(user);
                                                                                    setSinglePasswordValue('');
                                                                                    setShowSinglePassword(false);
                                                                                }}
                                                                                style={{ background: '#10b981', color: 'white', border: 'none', padding: '0.4rem 0.7rem', borderRadius: '5px', cursor: 'pointer', fontSize: '0.82rem' }}
                                                                            >
                                                                                Set Password
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setUserForm({ username: '', email: '', name: '', department: '', password: '', role: 'admin', isApproved: true });
                                                                                    setShowUserFormPassword(false);
                                                                                    startEdit(user, setUserForm);
                                                                                }}
                                                                                style={{ background: '#2196F3', color: 'white', border: 'none', padding: '0.4rem 0.7rem', borderRadius: '5px', cursor: 'pointer', fontSize: '0.82rem' }}
                                                                            >
                                                                                Edit
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    if (window.confirm(`Are you sure you want to delete user "${user.username}"?`)) {
                                                                                        handleGenericDelete(user._id, '/api/users', setUsers);
                                                                                    }
                                                                                }}
                                                                                style={{ background: '#ff4444', color: 'white', border: 'none', padding: '0.4rem 0.7rem', borderRadius: '5px', cursor: 'pointer', fontSize: '0.82rem' }}
                                                                            >
                                                                                Delete
                                                                            </button>
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            ))
                                                        )}
                                                    </tbody>
                                                </table>
                                            </div>

                                            {/* QUICK SINGLE-USER PASSWORD MODAL */}
                                            {passwordModalUser && (
                                                <div
                                                    style={{
                                                        position: 'fixed',
                                                        inset: 0,
                                                        background: 'rgba(0,0,0,0.65)',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        zIndex: 1200,
                                                        padding: '1rem'
                                                    }}
                                                    onClick={() => setPasswordModalUser(null)}
                                                >
                                                    <div
                                                        onClick={e => e.stopPropagation()}
                                                        style={{
                                                            width: '100%',
                                                            maxWidth: '420px',
                                                            background: 'var(--bg-card, #111827)',
                                                            border: '1px solid var(--glass-border)',
                                                            borderRadius: '14px',
                                                            padding: '1.5rem',
                                                            boxShadow: '0 20px 50px rgba(0,0,0,0.45)'
                                                        }}
                                                    >
                                                        <h3 style={{ margin: '0 0 0.35rem', color: 'var(--text-main)' }}>
                                                            Set Password for {passwordModalUser.username}
                                                        </h3>
                                                        <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                                                            Role: {String(passwordModalUser.role || '').toUpperCase()} {passwordModalUser.department ? `• ${passwordModalUser.department}` : ''}
                                                        </p>
                                                        <form onSubmit={handleSinglePasswordSubmit} style={{ display: 'grid', gap: '1rem' }}>
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                                                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>New Password (Min 4 Characters)</label>
                                                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                                    <input
                                                                        type={showSinglePassword ? 'text' : 'password'}
                                                                        value={singlePasswordValue}
                                                                        onChange={e => setSinglePasswordValue(e.target.value)}
                                                                        placeholder="Enter new password"
                                                                        minLength={4}
                                                                        required
                                                                        autoFocus
                                                                        style={{
                                                                            flex: 1,
                                                                            padding: '0.75rem',
                                                                            borderRadius: '8px',
                                                                            border: '1px solid var(--glass-border)',
                                                                            background: 'var(--bg-section)',
                                                                            color: 'var(--text-main)',
                                                                            outline: 'none'
                                                                        }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setShowSinglePassword(prev => !prev)}
                                                                        style={{
                                                                            padding: '0 0.85rem',
                                                                            borderRadius: '8px',
                                                                            border: '1px solid var(--glass-border)',
                                                                            background: 'var(--bg-section)',
                                                                            color: 'var(--text-main)',
                                                                            cursor: 'pointer'
                                                                        }}
                                                                    >
                                                                        {showSinglePassword ? 'Hide' : 'Show'}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPasswordModalUser(null)}
                                                                    style={{
                                                                        padding: '0.65rem 1rem',
                                                                        borderRadius: '8px',
                                                                        border: '1px solid var(--glass-border)',
                                                                        background: 'transparent',
                                                                        color: 'var(--text-muted)',
                                                                        cursor: 'pointer'
                                                                    }}
                                                                >
                                                                    Cancel
                                                                </button>
                                                                <button
                                                                    type="submit"
                                                                    className="btn btn-primary"
                                                                    disabled={singlePasswordSaving}
                                                                >
                                                                    {singlePasswordSaving ? 'Saving...' : 'Update Password'}
                                                                </button>
                                                            </div>
                                                        </form>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()
                            }
                        </div >
                        
                )}
                </div >

        </div >
    );
};

export default AdminDashboard;
