import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    FaBook, FaLaptop, FaLink, FaIdCard, FaGavel, FaSearch, FaUsers, FaImage, FaChevronRight, FaExternalLinkAlt,
    FaCheckCircle, FaBookOpen
} from 'react-icons/fa';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SEO from '../components/SEO';
import GlobalHero from '../components/GlobalHero';
import useScrollAnimation from '../hooks/useScrollAnimation';
import API_BASE_URL from '../api';
import LoadingBar from '../components/LoadingBar';

const DEFAULT_LIBRARY_DATA = {
    overview: {
        title: 'Welcome to Central Library',
        subtitle: 'The Heart of Learning & Research at EASA',
        description: `The EASA Central Library is a cornerstone of our academic excellence. It is meticulously designed to provide a serene and technologically advanced environment for students and faculty alike.\n\nWith over 35,000 volumes across diverse disciplines, our library serves as a knowledge nexus where tradition meets innovation. Whether you are seeking physical textbooks or accessing global electronic databases, we offer the resources necessary for your academic journey.`,
        image: 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?q=80&w=2070&auto=format&fit=crop',
        stats: [
            { label: 'Books', value: '35,000+' },
            { label: 'Journals', value: '150+' },
            { label: 'E-Books', value: '5,000+' },
            { label: 'Capacity', value: '300+' },
        ],
        highlights: [
            'State-of-the-art Digital Library',
            'Fully Automated Search (OPAC)',
            'Dedicated Research Section',
            '24/7 E-Resource Access'
        ]
    },
    eResources: [
        { name: 'IEEE Xplore', desc: 'The world\'s leading repository for engineering and technology research.', link: 'https://ieeexplore.ieee.org/', logo: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/21/IEEE_logo.svg/1200px-IEEE_logo.svg.png' },
        { name: 'J-GATE', desc: 'Electronic gateway to global e-journal literature.', link: '#', logo: 'https://upload.wikimedia.org/wikipedia/commons/2/2f/J-Gate_Logo.png' },
        { name: 'DELNET', desc: 'Inter-library loan and resource sharing network.', link: 'https://delnet.in/', logo: '' },
        { name: 'National Digital Library (NDLI)', desc: 'A virtual repository of learning resources for the nation.', link: 'https://ndl.iitkgp.ac.in/', logo: '' }
    ],
    openAccess: [
        { name: 'DOAJ (Journals)', url: 'https://doaj.org/', logo: 'https://doaj.org/static/doaj/images/logo.png' },
        { name: 'DOAB (Books)', url: 'https://www.doabooks.org/', logo: '' },
        { name: 'NPTEL Video Lectures', url: 'https://nptel.ac.in/', logo: 'https://nptel.ac.in/assets/nptel_assets/images/nptel-logo.png' },
        { name: 'SWAYAM Courses', url: 'https://swayam.gov.in/', logo: '' },
        { name: 'Shodhganga (Theses)', url: 'https://shodhganga.inflibnet.ac.in/', logo: '' }
    ],
    ndli: {
        description: `EASA College of Engineering is a registered member of the National Digital Library of India Club. Our students gain exclusive access to specialized webinars, certification programs, and a massive repository of over 6 crore learning resources.`,
        benefits: [
            'Exclusive training webinars by subject experts.',
            'Participation in National level competitions.',
            'Seamless access through Mobile Apps.',
            'Digital Certification for active participants.'
        ]
    },
    rules: [
        'Strict silence must be observed within the library premises.',
        'Valid Identity Cards are mandatory for entry and all transactions.',
        'Mobile phones must be switched off or placed in silent mode.',
        'Personal belongings like bags and umbrellas must be left at the property counter.',
        'Damaging books or library property will lead to heavy penalties.',
        'Books must be returned or renewed on or before the due date.'
    ],
    academicProfile: [
        { name: 'ORCID ID', desc: 'Universal researcher identifier for seamless citation tracking.' },
        { name: 'Google Scholar', desc: 'Public profile for tracking citations and H-index.' },
        { name: 'Vidwan Profile', desc: 'The National portal for Indian researchers.' },
        { name: 'ResearchGate', desc: 'Professional network for scientists and researchers.' }
    ],
    opac: {
        description: 'Our Online Public Access Catalog allows you to search for books, check availability, and track your borrowed items from any device.',
        cta: 'Launch Web OPAC Interface',
        link: '#'
    },
    staff: [
        { name: 'Dr. Subramanian', role: 'Librarian' },
        { name: 'Mr. Rajesh', role: 'Asst. Librarian' },
        { name: 'Ms. Priya', role: 'Library Assistant' }
    ],
    gallery: [
        'https://images.unsplash.com/photo-1521587760476-6c12a4b040da',
        'https://images.unsplash.com/photo-1507842217343-583bb7270b66',
        'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5',
        'https://images.unsplash.com/photo-1533174072545-e8d4aa97edf9',
        'https://images.unsplash.com/photo-1568667256549-094345857637',
        'https://images.unsplash.com/photo-1507842217343-583bb7270b66'
    ]
};

const mergeLibraryWithDefaults = (raw) => {
    if (!raw || typeof raw !== 'object') return DEFAULT_LIBRARY_DATA;
    const overviewRaw = raw.overview || {};
    const ndliRaw = raw.ndli || {};
    const opacRaw = raw.opac || {};
    const nonEmptyArr = (arr, fallback) => (Array.isArray(arr) && arr.length > 0 ? arr : fallback);

    return {
        ...raw,
        overview: {
            title: overviewRaw.title || DEFAULT_LIBRARY_DATA.overview.title,
            subtitle: overviewRaw.subtitle || DEFAULT_LIBRARY_DATA.overview.subtitle,
            description: overviewRaw.description || DEFAULT_LIBRARY_DATA.overview.description,
            image: overviewRaw.image || DEFAULT_LIBRARY_DATA.overview.image,
            stats: nonEmptyArr(overviewRaw.stats, DEFAULT_LIBRARY_DATA.overview.stats),
            highlights: nonEmptyArr(overviewRaw.highlights, DEFAULT_LIBRARY_DATA.overview.highlights)
        },
        eResources: nonEmptyArr(raw.eResources, DEFAULT_LIBRARY_DATA.eResources),
        openAccess: nonEmptyArr(raw.openAccess, DEFAULT_LIBRARY_DATA.openAccess),
        ndli: {
            description: ndliRaw.description || DEFAULT_LIBRARY_DATA.ndli.description,
            benefits: nonEmptyArr(ndliRaw.benefits, DEFAULT_LIBRARY_DATA.ndli.benefits)
        },
        rules: nonEmptyArr(raw.rules, DEFAULT_LIBRARY_DATA.rules),
        academicProfile: nonEmptyArr(raw.academicProfile, DEFAULT_LIBRARY_DATA.academicProfile),
        opac: {
            description: opacRaw.description || DEFAULT_LIBRARY_DATA.opac.description,
            cta: opacRaw.cta || DEFAULT_LIBRARY_DATA.opac.cta,
            link: opacRaw.link || DEFAULT_LIBRARY_DATA.opac.link
        },
        staff: nonEmptyArr(raw.staff, DEFAULT_LIBRARY_DATA.staff),
        gallery: nonEmptyArr(raw.gallery, DEFAULT_LIBRARY_DATA.gallery)
    };
};

const LibraryPage = () => {
    useScrollAnimation();
    const [activeTab, setActiveTab] = useState('overview');
    const [pageData, setPageData] = useState(null);
    const [loading, setLoading] = useState(true);

    const sections = [
        { id: 'overview', label: 'Overview', icon: <FaBook /> },
        { id: 'e-resources', label: 'E-RESOURCES', icon: <FaLaptop /> },
        { id: 'open-access', label: 'OPEN ACCESS RESOURCES', icon: <FaLink /> },
        { id: 'ndli', label: 'NDLI CLUB MEMBERSHIP', icon: <FaIdCard /> },
        { id: 'rules', label: 'RULES AND REGULATIONS', icon: <FaGavel /> },
        { id: 'opac', label: 'WEB OPAC', icon: <FaSearch /> },
        { id: 'staff', label: 'LIBRARY STAFFS', icon: <FaUsers /> },
        { id: 'gallery', label: 'GALLERY', icon: <FaImage /> },
    ];

    useEffect(() => {
        const fetchLibraryData = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/api/library`);
                if (res.ok) {
                    const data = await res.json();
                    if (data && Object.keys(data).length > 0) {
                        setPageData(data);
                    }
                }
            } catch (err) {
                console.error("Failed to fetch library data", err);
            } finally {
                setLoading(false);
            }
        };
        fetchLibraryData();
    }, []);

    // Merge API data section-by-section with defaults so no tab shows empty if DB is unseeded/partial
    const content = mergeLibraryWithDefaults(pageData);

    if (loading) return <div style={{ height: '100vh', background: 'var(--bg-dark)' }}><LoadingBar /></div>;

    return (
        <div style={{ background: 'var(--bg-main)', minHeight: '100vh', color: 'var(--text-main)' }}>
            <SEO title="Library | EASA College" description="Explore the wealth of information at the EASA Central Library. Physical and digital resources for engineering excellence." />
            <Navbar />

            <GlobalHero
                pageKey="library"
                defaultTitle="Central Library"
                defaultSubtitle="Empowering your intellect through global resources"
                defaultImage={content?.overview?.image}
            />

            <div className="container" style={{ padding: '4rem 1.5rem', display: 'flex', flexWrap: 'wrap', gap: '3rem' }}>

                {/* SIDE MENU */}
                <aside style={{ flex: '1 1 280px', position: 'sticky', top: '100px', height: 'fit-content' }}>
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        style={{ padding: '1.5rem', background: 'var(--bg-card)', borderRadius: '24px', border: '1px solid var(--glass-border)', boxShadow: '0 10px 30px rgba(0,0,0,0.05)' }}
                    >
                        <h3 style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '2px', color: 'var(--secondary)', marginBottom: '1rem', borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.5rem', fontWeight: '800' }}>Explore Library</h3>
                        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {sections.map(sec => (
                                <button
                                    key={sec.id}
                                    onClick={() => setActiveTab(sec.id)}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '12px',
                                        padding: '1rem',
                                        borderRadius: '12px',
                                        border: 'none',
                                        background: activeTab === sec.id ? 'var(--secondary)' : 'transparent',
                                        color: activeTab === sec.id ? 'var(--bg-dark)' : 'var(--text-muted)',
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        transition: 'all 0.2s ease',
                                        fontWeight: activeTab === sec.id ? '700' : '500',
                                        fontSize: '0.9rem'
                                    }}
                                >
                                    <span style={{ fontSize: '1.1rem', display: 'flex' }}>{sec.icon}</span>
                                    <span style={{ flex: 1 }}>{sec.label}</span>
                                    {activeTab === sec.id && <FaChevronRight style={{ fontSize: '0.7rem' }} />}
                                </button>
                            ))}
                        </nav>
                    </motion.div>
                </aside>

                {/* MAIN CONTENT */}
                <main style={{ flex: '3 1 600px', position: 'relative' }}>
                    <AnimatePresence mode="wait">
                        <motion.div
                            key={activeTab}
                            initial={{ opacity: 0, y: 15 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -15 }}
                            transition={{ duration: 0.4, ease: "easeOut" }}
                        >
                            <div style={{ padding: '3.5rem', minHeight: '600px', background: 'var(--bg-card)', borderRadius: '32px', border: '1px solid var(--glass-border)', boxShadow: '0 20px 50px rgba(0,0,0,0.05)' }}>

                                {/* Header of Content */}
                                <div style={{ marginBottom: '3.5rem' }}>
                                    <div style={{ color: 'var(--secondary)', fontWeight: '800', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '3px', marginBottom: '0.5rem' }}>
                                        {activeTab === 'overview' ? 'Central Library' : 'Resource Section'}
                                    </div>
                                    <h2 style={{ fontSize: '3rem', margin: '0 0 1rem', fontWeight: '900', lineHeight: '1.1', color: 'var(--text-main)' }}>
                                        {activeTab === 'overview' ? content.overview.title : sections.find(s => s.id === activeTab)?.label}
                                    </h2>
                                    {activeTab === 'overview' && (
                                        <p style={{ fontSize: '1.2rem', color: 'var(--text-muted)', borderLeft: '4px solid var(--secondary)', paddingLeft: '1.5rem', fontWeight: '500' }}>
                                            {content.overview.subtitle}
                                        </p>
                                    )}
                                </div>

                                {activeTab === 'overview' && (
                                    <>
                                        <div style={{ whiteSpace: 'pre-line', lineHeight: '1.8', fontSize: '1.1rem', marginBottom: '3.5rem', color: 'var(--text-muted)' }}>
                                            {content.overview.description}
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.5rem', marginBottom: '3.5rem' }}>
                                            {content.overview.stats?.map(s => (
                                                <div key={s.label} style={{ padding: '2rem 1rem', borderRadius: '24px', background: 'var(--glass-highlight)', border: '1px solid var(--glass-border)', textAlign: 'center' }}>
                                                    <div style={{ fontSize: '2.5rem', fontWeight: '900', color: 'var(--secondary)', marginBottom: '0.25rem' }}>{s.value}</div>
                                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: '700' }}>{s.label}</div>
                                                </div>
                                            ))}
                                        </div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.2rem' }}>
                                            {content.overview.highlights?.map(h => (
                                                <div key={h} style={{ display: 'flex', alignItems: 'center', gap: '15px', padding: '1.2rem 1.5rem', borderRadius: '16px', background: 'var(--glass-highlight)', border: '1px solid var(--glass-border)' }}>
                                                    <FaCheckCircle color="var(--secondary)" size={18} />
                                                    <span style={{ fontWeight: '600', fontSize: '1rem', color: 'var(--text-main)' }}>{h}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </>
                                )}

                                {activeTab === 'e-resources' && (
                                    <div style={{ display: 'grid', gap: '2rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
                                        {content.eResources?.map((r, idx) => (
                                            <div key={r.name || idx} className="resource-card-hover" style={{ padding: '2.5rem', borderRadius: '24px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', cursor: 'pointer', transition: 'all 0.3s ease' }} onClick={() => r.link && r.link !== '#' && window.open(r.link, '_blank', 'noopener,noreferrer')}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
                                                    {r.logo ? (
                                                        <img src={r.logo} alt={r.name} onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ height: '60px', objectFit: 'contain', maxWidth: '180px' }} />
                                                    ) : (
                                                        <h3 style={{ fontSize: '1.8rem', fontWeight: '800', margin: 0 }}>{r.name}</h3>
                                                    )}
                                                    <div className="link-circle" style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'var(--glass-highlight)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-main)', border: '1px solid var(--glass-border)' }}>
                                                        <FaExternalLinkAlt />
                                                    </div>
                                                </div>
                                                <div>
                                                    <h4 style={{ fontSize: '1.3rem', fontWeight: '800', marginBottom: '0.5rem', color: 'var(--text-main)' }}>{r.name}</h4>
                                                    <p style={{ color: 'var(--text-muted)', fontSize: '1rem', lineHeight: '1.6', margin: 0 }}>{r.desc}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {activeTab === 'open-access' && (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '2rem' }}>
                                        {content.openAccess?.map((l, idx) => (
                                            <a key={l.name || idx} href={l.url} target="_blank" rel="noopener noreferrer" className="resource-card-hover" style={{ padding: '3rem 2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', textDecoration: 'none', borderRadius: '24px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', transition: 'all 0.3s ease' }}>
                                                <div style={{ height: '100px', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', marginBottom: '0.5rem' }}>
                                                    {l.logo ? (
                                                        <img src={l.logo} alt={l.name} onError={(e) => { e.currentTarget.style.display = 'none'; }} style={{ maxHeight: '100%', maxWidth: '90%', objectFit: 'contain' }} />
                                                    ) : (
                                                        <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'var(--primary-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                            <FaLink color="var(--primary)" size={32} />
                                                        </div>
                                                    )}
                                                </div>
                                                <h4 style={{ color: 'var(--text-main)', fontSize: '1.2rem', fontWeight: '800' }}>{l.name}</h4>
                                                <span className="btn" style={{ fontSize: '0.8rem', padding: '0.5rem 1.2rem' }}>Visit Library</span>
                                            </a>
                                        ))}
                                    </div>
                                )}

                                {activeTab === 'ndli' && (
                                    <div style={{ display: 'grid', gap: '3rem' }}>
                                        <p style={{ color: 'var(--text-muted)', fontSize: '1.2rem', lineHeight: '1.8' }}>{content.ndli?.description}</p>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
                                            {content.ndli?.benefits?.map((b, i) => (
                                                <div key={i} style={{ padding: '2rem', borderRadius: '24px', background: 'var(--glass-highlight)', border: '1px solid var(--glass-border)', display: 'flex', alignItems: 'flex-start', gap: '20px' }}>
                                                    <div style={{ background: 'var(--secondary)', color: 'var(--bg-dark)', width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                        <FaBookOpen size={16} />
                                                    </div>
                                                    <span style={{ fontSize: '1.05rem', color: 'var(--text-main)', lineHeight: '1.6', fontWeight: '500' }}>{b}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {activeTab === 'rules' && (
                                    <div style={{ display: 'grid', gap: '1.2rem' }}>
                                        {content.rules?.map((p, i) => (
                                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '2rem', padding: '1.5rem 2.5rem', background: 'var(--glass-highlight)', borderRadius: '20px', border: '1px solid var(--glass-border)' }}>
                                                <span style={{ fontSize: '1.5rem', fontWeight: '900', color: 'var(--secondary)', opacity: 0.3, minWidth: '40px' }}>{String(i + 1).padStart(2, '0')}</span>
                                                <p style={{ fontSize: '1.1rem', color: 'var(--text-main)', margin: 0, lineHeight: '1.6' }}>{p}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {activeTab === 'staff' && (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '2.5rem' }}>
                                        {content.staff?.map((m, idx) => (
                                            <div key={m.name || idx} style={{ padding: '2.5rem 2rem', textAlign: 'center', borderRadius: '24px', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', boxShadow: '0 10px 30px rgba(0,0,0,0.05)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '0.6rem' }}>
                                                <h3 style={{ fontSize: '1.4rem', fontWeight: '900', margin: 0, color: 'var(--text-main)' }}>{m.name}</h3>
                                                <p style={{ color: 'var(--secondary)', textTransform: 'uppercase', fontSize: '0.8rem', letterSpacing: '2px', fontWeight: '800', margin: 0 }}>{m.role}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {activeTab === 'opac' && (
                                    <div style={{ textAlign: 'center', padding: '5rem 0' }}>
                                        <div style={{ width: '120px', height: '120px', background: 'var(--primary-glow)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 2.5rem' }}>
                                            <FaSearch size={40} color="var(--primary)" />
                                        </div>
                                        <h2 style={{ marginBottom: '1.5rem', fontSize: '2.5rem', fontWeight: '900' }}>Web OPAC Access</h2>
                                        <p style={{ color: 'var(--text-muted)', marginBottom: '3.5rem', maxWidth: '600px', margin: '0 auto 3.5rem', fontSize: '1.2rem', lineHeight: '1.8' }}>{content.opac?.description}</p>
                                        <a href={content.opac?.link} className="btn btn-primary" style={{ padding: '1.2rem 4rem', fontSize: '1.1rem' }}>{content.opac?.cta || 'Launch Online Catalog'}</a>
                                    </div>
                                )}

                                {activeTab === 'gallery' && (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '2rem' }}>
                                        {content.gallery?.map((img, i) => (
                                            <motion.div
                                                key={i}
                                                whileHover={{ y: -10 }}
                                                style={{ height: '240px', borderRadius: '24px', overflow: 'hidden', border: '1px solid var(--glass-border)', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}
                                            >
                                                <img src={img} alt={`Library ${i}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                            </motion.div>
                                        ))}
                                    </div>
                                )}

                            </div>
                        </motion.div>
                    </AnimatePresence>
                </main>
            </div>

            <Footer />
            <style>{`
                .resource-card-hover:hover {
                    background: var(--secondary) !important;
                    transform: translateY(-8px);
                    box-shadow: 0 30px 60px -15px rgba(230, 182, 39, 0.3) !important;
                    border-color: var(--secondary) !important;
                }
                .resource-card-hover:hover h4, 
                .resource-card-hover:hover h3, 
                .resource-card-hover:hover p,
                .resource-card-hover:hover .link-circle { 
                    color: var(--bg-dark) !important; 
                }
                .resource-card-hover:hover .link-circle {
                    background: rgba(0,0,0,0.1) !important;
                    border-color: rgba(0,0,0,0.1) !important;
                }
                .resource-card-hover:hover .btn {
                    background: var(--bg-dark) !important;
                    color: white !important;
                }
                
                @media (max-width: 1024px) {
                    .container {
                        flex-direction: column;
                        padding: 2rem 1rem !important;
                    }
                    aside { 
                        position: sticky !important; 
                        top: 100px; 
                        flex: 0 0 auto !important; 
                        order: -1 !important; 
                        width: 100%; 
                        margin-top: 0 !important;
                        margin-bottom: 2rem;
                        background: var(--bg-main);
                        z-index: 90;
                        padding: 10px 0;
                        border-bottom: 1px solid var(--glass-border);
                    }
                    aside > div {
                        display: flex;
                        overflow-x: auto;
                        padding: 0.5rem !important;
                        background: transparent !important;
                        box-shadow: none !important;
                        border: none !important;
                        gap: 1rem;
                        -ms-overflow-style: none;
                        scrollbar-width: none;
                        width: 100%;
                    }
                    aside > div::-webkit-scrollbar {
                        display: none;
                    }
                    aside h3 {
                        display: none;
                    }
                    aside nav {
                        flex-direction: row !important;
                        gap: 10px !important;
                        width: max-content;
                    }
                    aside nav button {
                        white-space: nowrap;
                        padding: 0.6rem 1.2rem !important;
                        border-radius: 50px !important;
                        background: var(--bg-card) !important;
                        border: 1px solid var(--glass-border) !important;
                        flex-shrink: 0;
                        margin-bottom: 0 !important;
                    }
                    aside nav button span:first-child {
                        font-size: 1rem !important;
                    }
                    main { 
                        flex: 1 1 100% !important; 
                        order: 2 !important; 
                    }
                }
            `}</style>
        </div>
    );
};

export default LibraryPage;
