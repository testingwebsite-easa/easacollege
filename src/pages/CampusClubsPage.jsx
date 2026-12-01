import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SEO from '../components/SEO';
import GlobalHero from '../components/GlobalHero';
import MADClubDetail from '../components/MADClubDetail';
import ClubCellEventsTable from '../components/ClubCellEventsTable';
import API_BASE_URL from '../api';
import {
    DEFAULT_CLUBS,
    mergeClubCellsWithDb,
    resolveClubCellLogos,
    isNssItem,
    normalizeClubCellKey,
    normalizeEventImageList
} from '../data/clubsCellsData';
import clubsHeroImg from '../assets/clubs_hero_unique.webp';
import useScrollAnimation from '../hooks/useScrollAnimation';
import './CampusClubsPage.css';

// Fallback mock events when no database club events exist yet
const fallbackClubEvents = [
    { id: 1, clubName: "0s & 1s Club", title: "Tech Symposium 2024", date: "March 15, 2024", image: clubsHeroImg },
    { id: 2, clubName: "Music & Dance Club", title: "Cultural Night", date: "April 02, 2024", image: clubsHeroImg },
    { id: 3, clubName: "Fine Arts Club", title: "Art Expo", date: "April 10, 2024", image: clubsHeroImg }
];

const CampusClubsPage = () => {
    useScrollAnimation();
    const [searchParams] = useSearchParams();
    const clubParam = (searchParams.get('club') || '').trim();
    const [selection, setSelection] = useState({ forParam: clubParam, id: null });
    const [clubsList, setClubsList] = useState(DEFAULT_CLUBS);

    useEffect(() => {
        let cancelled = false;
        fetch(`${API_BASE_URL}/api/clubs-cells?category=Club`, { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : []))
            .then(dbClubs => {
                if (!cancelled && Array.isArray(dbClubs)) {
                    setClubsList(mergeClubCellsWithDb(DEFAULT_CLUBS, dbClubs));
                }
            })
            .catch(err => console.error('Error fetching clubs:', err));
        return () => {
            cancelled = true;
        };
    }, []);

    const matchedParamClub = clubParam
        ? clubsList.find(c => {
            const lower = clubParam.toLowerCase();
            if (lower === 'mad' || lower === '2') return c.id === 2 || c.key === 'mad';
            return (
                String(c.id) === clubParam ||
                String(c._id || '') === clubParam ||
                String(c.slug || '').toLowerCase() === lower ||
                String(c.key || '').toLowerCase() === lower ||
                normalizeClubCellKey(c.name) === normalizeClubCellKey(clubParam)
            );
        })
        : null;

    const activeClubId = selection.forParam === clubParam && selection.id !== null
        ? selection.id
        : (matchedParamClub ? matchedParamClub.id : 'overview');
    const setActiveClubId = (nextId) => setSelection({ forParam: clubParam, id: nextId });

    const activeClub = clubsList.find(c => c.id === activeClubId || c.key === activeClubId || c.slug === activeClubId);
    const aggregatedClubEvents = clubsList.flatMap(c =>
        (Array.isArray(c.events) ? c.events : []).map(ev => ({
            ...ev,
            clubName: c.name,
            images: normalizeEventImageList(ev)
        }))
    );
    const displayUpcomingEvents = aggregatedClubEvents.length > 0
        ? aggregatedClubEvents
        : fallbackClubEvents.map(ev => ({ ...ev, images: normalizeEventImageList(ev) }));

    return (
        <div className="page-wrapper">
            <SEO
                title="Campus Clubs & Societies | EASA College"
                description="Discover, Engage, Lead, and Thrive with EASA College's vibrant student clubs and technical societies."
            />
            <Navbar />

            <main className="min-h-screen bg-main pb-20">
                <GlobalHero
                    pageKey="clubs"
                    defaultTitle="Campus Clubs & Societies"
                    defaultSubtitle="Discover. Engage. Lead. Thrive."
                    defaultImage={clubsHeroImg}
                />

                {/* Clubs Sidebar Layout */}
                <section className="container mx-auto px-4 clubs-content-wrapper animate-on-scroll">
                    <div className="clubs-page-container">

                        {/* Sidebar */}
                        <div className="clubs-sidebar">
                            <div className="glass-card clubs-list-card">
                                <h3 className="clubs-list-title">Clubs List</h3>
                                <div className="clubs-list">
                                    {/* Overview Option */}
                                    <button
                                        onClick={() => setActiveClubId('overview')}
                                        className={`club-nav-btn ${activeClubId === 'overview' ? 'active' : ''}`}
                                    >
                                        {activeClubId === 'overview' && (
                                            <motion.div
                                                layoutId="activeIndicator"
                                                className="active-indicator"
                                            />
                                        )}
                                        <span className="truncate">Overview</span>
                                    </button>

                                    {/* Events Option */}
                                    <button
                                        onClick={() => setActiveClubId('events')}
                                        className={`club-nav-btn ${activeClubId === 'events' ? 'active' : ''}`}
                                    >
                                        {activeClubId === 'events' && (
                                            <motion.div
                                                layoutId="activeIndicator"
                                                className="active-indicator"
                                            />
                                        )}
                                        <span className="truncate">Events</span>
                                    </button>

                                    {clubsList.map((club) => (
                                        <button
                                            key={club.id || club.slug}
                                            onClick={() => setActiveClubId(club.id)}
                                            className={`club-nav-btn ${activeClubId === club.id ? 'active' : ''}`}
                                        >
                                            {/* Selection Indicator */}
                                            {activeClubId === club.id && (
                                                <motion.div
                                                    layoutId="activeIndicator"
                                                    className="active-indicator"
                                                />
                                            )}
                                            <span className="truncate">{club.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Main Content Area */}
                        <div className="club-content-area">
                            <AnimatePresence mode="wait">
                                {activeClubId === 'overview' ? (
                                    <motion.div
                                        key="overview"
                                        initial={{ opacity: 0, scale: 0.95 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                        transition={{ duration: 0.3 }}
                                        className="glass-card club-details-card"
                                        style={{ justifyContent: 'center' }}
                                    >
                                        <div className="club-bg-decoration"></div>

                                        <motion.div
                                            initial={{ y: 20, opacity: 0 }}
                                            animate={{ y: 0, opacity: 1 }}
                                            transition={{ delay: 0.1 }}
                                            style={{ position: 'relative', zIndex: 1, maxWidth: '800px' }}
                                        >
                                            <h2 className="club-title">Overview</h2>
                                            <div className="club-divider"></div>

                                            <p className="club-description" style={{ fontSize: '1.25rem', marginBottom: '2rem' }}>
                                                Our clubs and societies provide students with opportunities to explore interests, develop skills,
                                                and build leadership while fostering creativity, teamwork, and social responsibility.
                                            </p>

                                            <p className="club-description">
                                                Each club offers a unique space to learn, grow, and make an impact beyond the classroom.
                                                Whether you are interested in technology, arts, culture, or social service, there is a community waiting for you at EASA.
                                            </p>
                                        </motion.div>
                                    </motion.div>
                                ) : activeClubId === 'events' ? (
                                    <motion.div
                                        key="events"
                                        initial={{ opacity: 0, scale: 0.95 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                        transition={{ duration: 0.3 }}
                                        className="glass-card club-details-card"
                                    >
                                        <div className="club-bg-decoration"></div>

                                        <h2 className="club-title">Upcoming Events</h2>
                                        <div className="club-divider"></div>

                                        {aggregatedClubEvents.length > 0 ? (
                                            <div style={{ width: '100%', zIndex: 1 }}>
                                                <ClubCellEventsTable
                                                    events={aggregatedClubEvents.map(ev => ({
                                                        ...ev,
                                                        title: ev.clubName ? `${ev.title} (${ev.clubName})` : ev.title
                                                    }))}
                                                />
                                            </div>
                                        ) : (
                                            <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-6" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem', zIndex: 1 }}>
                                                {displayUpcomingEvents.map((event, idx) => (
                                                    <div key={event.id || event._id || idx} className="glass-card p-4" style={{ padding: '1rem', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)' }}>
                                                        {event.images?.[0] && (
                                                            <div className="aspect-video w-full mb-4 rounded-lg overflow-hidden bg-black/50">
                                                                <img src={event.images[0]} alt={event.title} className="w-full h-full object-cover hover:scale-105 transition-transform duration-500" />
                                                            </div>
                                                        )}
                                                        <div className="text-left">
                                                            <span className="text-sm text-[#FCCA26]" style={{ color: 'var(--accent-yellow)', fontSize: '0.875rem' }}>{event.date}</span>
                                                            <h3 className="text-xl font-bold text-white mb-1" style={{ fontSize: '1.25rem', color: 'var(--text-main)', marginTop: '0.25rem' }}>{event.title}</h3>
                                                            <p className="text-sm text-white/60" style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{event.clubName}</p>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </motion.div>
                                ) : activeClubId === 2 || activeClubId === 'mad' ? (
                                    <motion.div
                                        key="mad-club-view"
                                        initial={{ opacity: 0, scale: 0.96 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.96 }}
                                        transition={{ duration: 0.3 }}
                                        className="glass-card club-details-card"
                                        style={{ padding: '2rem 1.5rem' }}
                                    >
                                        <MADClubDetail />
                                        {Array.isArray(activeClub?.events) && activeClub.events.length > 0 && (
                                            <div className="club-activities-box" style={{ marginTop: '2rem' }}>
                                                <h4 className="activities-title">
                                                    <span>Activities &amp; Highlights</span>
                                                </h4>
                                                <ClubCellEventsTable events={activeClub.events} />
                                            </div>
                                        )}
                                    </motion.div>
                                ) : (
                                    <motion.div
                                        key={activeClubId}
                                        initial={{ opacity: 0, scale: 0.95 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.95 }}
                                        transition={{ duration: 0.3 }}
                                        className="glass-card club-details-card"
                                    >
                                        {/* Background decorative element */}
                                        <div className="club-bg-decoration"></div>

                                        {/* Official Logo(s) */}
                                        {(() => {
                                            const { primaryLogo, additionalLogos } = resolveClubCellLogos(activeClub);
                                            return (
                                                <motion.div
                                                    initial={{ y: 20, opacity: 0 }}
                                                    animate={{ y: 0, opacity: 1 }}
                                                    transition={{ delay: 0.1 }}
                                                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 1 }}
                                                >
                                                    <div
                                                        className="club-logo-container"
                                                        style={{ marginBottom: additionalLogos.length > 0 ? '0.9rem' : '2rem' }}
                                                    >
                                                        <img
                                                            src={primaryLogo}
                                                            alt={`${activeClub?.name || 'Club'} Official Logo`}
                                                            className="club-logo-img"
                                                        />
                                                    </div>
                                                    {additionalLogos.length > 0 && (
                                                        <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '1.75rem' }}>
                                                            {additionalLogos.map((logoUrl, lIdx) => (
                                                                <div key={lIdx} style={{ width: '72px', height: '72px', borderRadius: '50%', background: '#ffffff', padding: '6px', border: '2px solid var(--glass-border)', boxShadow: '0 6px 18px rgba(0,0,0,0.22)', overflow: 'hidden' }}>
                                                                    <img src={logoUrl} alt={`${activeClub?.name || 'Club'} Official Emblem ${lIdx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </motion.div>
                                            );
                                        })()}

                                        {/* Club Title & Description */}
                                        <motion.div
                                            initial={{ y: 20, opacity: 0 }}
                                            animate={{ y: 0, opacity: 1 }}
                                            transition={{ delay: 0.2 }}
                                            style={{ width: '100%', position: 'relative', zIndex: 1 }}
                                        >
                                            <h2 className="club-title">
                                                {activeClub?.name}
                                            </h2>

                                            {activeClub?.tagline && (
                                                <div style={{
                                                    display: 'inline-block',
                                                    padding: '0.35rem 1rem',
                                                    borderRadius: '50px',
                                                    background: 'rgba(252, 202, 38, 0.14)',
                                                    border: '1px solid rgba(252, 202, 38, 0.35)',
                                                    color: 'var(--accent-yellow)',
                                                    fontSize: '0.82rem',
                                                    fontWeight: '800',
                                                    letterSpacing: '1.2px',
                                                    marginBottom: '1.25rem'
                                                }}>
                                                    {activeClub.tagline}
                                                </div>
                                            )}

                                            <div className="club-divider"></div>

                                            <div className="club-description" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                                                {String(activeClub?.description || '')
                                                    .split('\n')
                                                    .map(line => line.trim())
                                                    .filter(Boolean)
                                                    .map((paragraph, pIdx) => (
                                                        <p key={pIdx} style={{ margin: 0, lineHeight: '1.7' }}>
                                                            {paragraph}
                                                        </p>
                                                    ))}
                                            </div>
                                        </motion.div>

                                        {/* Activities & Highlights (+ Events Table) */}
                                        {((activeClub?.activities && activeClub.activities.length > 0) || (activeClub?.events && activeClub.events.length > 0) || isNssItem(activeClub)) && (
                                            <motion.div
                                                initial={{ y: 20, opacity: 0 }}
                                                animate={{ y: 0, opacity: 1 }}
                                                transition={{ delay: 0.3 }}
                                                className="club-activities-box"
                                            >
                                                <h4 className="activities-title">
                                                    <span>Activities & Highlights</span>
                                                </h4>
                                                {Array.isArray(activeClub?.activities) && activeClub.activities.length > 0 && (
                                                    <div className="activities-grid">
                                                        {activeClub.activities.map((activity, idx) => (
                                                            <div key={idx} className="activity-item group/item">
                                                                <span className="activity-icon">
                                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                                                        <path d="M5 12L9 16L19 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                                                                    </svg>
                                                                </span>
                                                                <span className="activity-text">{activity}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                <ClubCellEventsTable
                                                    events={activeClub?.events || []}
                                                    showEmptyTable={isNssItem(activeClub)}
                                                    emptyMessage="NSS events added from Admin Panel -> Clubs & Cells will appear here."
                                                />
                                            </motion.div>
                                        )}

                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                </section>

                {/* Why Join & Get Involved */}
                <section className="container mx-auto px-4 clubs-section-spacing">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}>
                        {/* Why Join */}
                        <div className="glass-card animate-on-scroll">
                            <h2 className="text-2xl font-bold mb-6 text-gradient" style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Why Join a Club?</h2>
                            <ul className="space-y-4" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                {[
                                    "Explore your passions",
                                    "Develop leadership and teamwork skills",
                                    "Gain real-world experience",
                                    "Build lasting friendships",
                                    "Create meaningful impact"
                                ].map((item, i) => (
                                    <li key={i} className="flex items-center gap-3 text-text-main" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', color: 'var(--text-main)' }}>
                                        <span className="w-2 h-2 rounded-full bg-[#FCCA26]" style={{ width: '0.5rem', height: '0.5rem', borderRadius: '50%', backgroundColor: '#FCCA26' }}></span>
                                        {item}
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* Get Involved */}
                        <div className="glass-card animate-on-scroll delay-200">
                            <h2 className="text-2xl font-bold mb-6 text-gradient" style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Get Involved</h2>
                            <p className="text-text-muted mb-6" style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>Joining a club is simple:</p>
                            <div className="space-y-6" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                                {[
                                    { step: "01", title: "Explore your interests", desc: "Browse through our diverse range of clubs." },
                                    { step: "02", title: "Register", desc: "Contact the club coordinator to sign up." },
                                    { step: "03", title: "Participate", desc: "Attend events, contribute ideas, and lead initiatives." }
                                ].map((item, i) => (
                                    <div key={i} className="flex gap-4" style={{ display: 'flex', gap: '1rem' }}>
                                        <span className="text-3xl font-bold text-[#FCCA26]/20" style={{ fontSize: '1.875rem', fontWeight: 'bold', color: 'rgba(252, 202, 38, 0.2)' }}>{item.step}</span>
                                        <div>
                                            <h3 className="font-bold text-text-main" style={{ fontWeight: 'bold', color: 'var(--text-main)' }}>{item.title}</h3>
                                            <p className="text-sm text-text-muted" style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{item.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

            </main>
            <Footer />
        </div>
    );
};

export default CampusClubsPage;
