import React, { useState, useEffect } from 'react';
import { FaImages, FaTimes, FaChevronLeft, FaChevronRight, FaCalendarAlt } from 'react-icons/fa';
import { normalizeEventImageList } from '../data/clubsCellsData';

const formatDateLabel = (rawDate) => {
    if (!rawDate) return '-';
    const str = String(rawDate).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [y, m, d] = str.split('-');
        return `${d}-${m}-${y}`;
    }
    return str;
};

const ClubCellEventsTable = ({
    events = [],
    showEmptyTable = false,
    emptyMessage = 'No events recorded yet. Events added from the Admin Panel will appear here.',
    renderActions = null
}) => {
    const [activeGallery, setActiveGallery] = useState(null); // { title, date, images, index }

    const normalizedEvents = (Array.isArray(events) ? events : []).map(ev => ({
        ...ev,
        resolvedImages: normalizeEventImageList(ev)
    }));

    useEffect(() => {
        if (!activeGallery) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setActiveGallery(null);
            } else if (e.key === 'ArrowRight' && activeGallery.images.length > 1) {
                setActiveGallery(prev => prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null);
            } else if (e.key === 'ArrowLeft' && activeGallery.images.length > 1) {
                setActiveGallery(prev => prev ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length } : null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [activeGallery]);

    if (!showEmptyTable && normalizedEvents.length === 0) {
        return null;
    }

    return (
        <div style={{
            position: 'relative',
            width: '100%',
            minHeight: activeGallery ? '440px' : 'auto',
            marginTop: '1.75rem',
            textAlign: 'left',
            borderRadius: '14px',
            overflow: 'hidden'
        }}>
            <div style={{
                overflowX: 'auto',
                borderRadius: '14px',
                border: '1px solid var(--glass-border)',
                background: 'rgba(15, 23, 42, 0.55)'
            }}>
                <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    minWidth: '520px',
                    fontSize: '0.95rem'
                }}>
                    <thead>
                        <tr style={{
                            background: 'linear-gradient(90deg, rgba(230, 182, 39, 0.16), rgba(45, 44, 122, 0.35))',
                            borderBottom: '1px solid var(--glass-border)'
                        }}>
                            <th style={{ padding: '0.9rem 1rem', color: 'var(--accent-yellow, #FCCA26)', fontWeight: '800', width: '75px', textAlign: 'center' }}>S.No</th>
                            <th style={{ padding: '0.9rem 1rem', color: 'var(--accent-yellow, #FCCA26)', fontWeight: '800', width: '140px', textAlign: 'left' }}>Date</th>
                            <th style={{ padding: '0.9rem 1rem', color: 'var(--accent-yellow, #FCCA26)', fontWeight: '800', textAlign: 'left' }}>Events</th>
                            <th style={{ padding: '0.9rem 1rem', color: 'var(--accent-yellow, #FCCA26)', fontWeight: '800', width: '165px', textAlign: 'center' }}>Image</th>
                            {renderActions && (
                                <th style={{ padding: '0.9rem 1rem', color: 'var(--accent-yellow, #FCCA26)', fontWeight: '800', width: '140px', textAlign: 'center' }}>Actions</th>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {normalizedEvents.length === 0 ? (
                            <tr>
                                <td colSpan={renderActions ? 5 : 4} style={{ padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.92rem' }}>
                                    {emptyMessage}
                                </td>
                            </tr>
                        ) : (
                            normalizedEvents.map((ev, idx) => (
                                <tr
                                    key={ev._id || idx}
                                    style={{
                                        borderBottom: idx === normalizedEvents.length - 1 ? 'none' : '1px solid var(--glass-border)',
                                        background: idx % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)'
                                    }}
                                >
                                    <td style={{ padding: '0.9rem 1rem', textAlign: 'center', fontWeight: '700', color: 'var(--text-main)' }}>
                                        {idx + 1}
                                    </td>
                                    <td style={{ padding: '0.9rem 1rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', fontWeight: '600' }}>
                                        {formatDateLabel(ev.date)}
                                    </td>
                                    <td style={{ padding: '0.9rem 1rem', color: 'var(--text-main)' }}>
                                        <div style={{ fontWeight: '700', lineHeight: '1.4' }}>
                                            {ev.title || ev.eventName}
                                        </div>
                                        {ev.description && (
                                            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.25rem', lineHeight: '1.45' }}>
                                                {ev.description}
                                            </div>
                                        )}
                                    </td>
                                    <td style={{ padding: '0.9rem 1rem', textAlign: 'center' }}>
                                        {ev.resolvedImages.length > 0 ? (
                                            <button
                                                type="button"
                                                onClick={() => setActiveGallery({
                                                    title: ev.title || ev.eventName || 'Event Images',
                                                    date: formatDateLabel(ev.date),
                                                    images: ev.resolvedImages,
                                                    index: 0
                                                })}
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    gap: '6px',
                                                    padding: '0.5rem 0.95rem',
                                                    borderRadius: '8px',
                                                    border: '1px solid rgba(252, 202, 38, 0.45)',
                                                    background: 'rgba(252, 202, 38, 0.14)',
                                                    color: 'var(--accent-yellow, #FCCA26)',
                                                    fontWeight: '700',
                                                    fontSize: '0.84rem',
                                                    cursor: 'pointer',
                                                    whiteSpace: 'nowrap'
                                                }}
                                            >
                                                <FaImages />
                                                <span>View Images{ev.resolvedImages.length > 1 ? ` (${ev.resolvedImages.length})` : ''}</span>
                                            </button>
                                        ) : (
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>-</span>
                                        )}
                                    </td>
                                    {renderActions && (
                                        <td style={{ padding: '0.9rem 1rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                            {renderActions(ev, idx)}
                                        </td>
                                    )}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {activeGallery && (
                <div
                    onClick={() => setActiveGallery(null)}
                    style={{
                        position: 'absolute',
                        inset: 0,
                        zIndex: 20,
                        background: 'rgba(2, 6, 23, 0.86)',
                        backdropFilter: 'blur(6px)',
                        borderRadius: '14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0.85rem',
                        overflowY: 'auto'
                    }}
                >
                    <div
                        onClick={e => e.stopPropagation()}
                        style={{
                            width: '100%',
                            maxWidth: '720px',
                            maxHeight: '100%',
                            background: 'var(--bg-card, #0f172a)',
                            border: '1px solid var(--glass-border)',
                            borderRadius: '16px',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            boxShadow: '0 20px 45px rgba(0, 0, 0, 0.65)'
                        }}
                    >
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '1rem 1.25rem',
                            borderBottom: '1px solid var(--glass-border)',
                            gap: '1rem'
                        }}>
                            <div>
                                <h4 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: '800' }}>
                                    {activeGallery.title}
                                </h4>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.2rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                    {activeGallery.date && activeGallery.date !== '-' && (
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                            <FaCalendarAlt size={11} /> {activeGallery.date}
                                        </span>
                                    )}
                                    <span>Image {activeGallery.index + 1} of {activeGallery.images.length}</span>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveGallery(null)}
                                aria-label="Close image viewer"
                                style={{
                                    width: '36px',
                                    height: '36px',
                                    borderRadius: '50%',
                                    border: '1px solid var(--glass-border)',
                                    background: 'rgba(255,255,255,0.08)',
                                    color: 'var(--text-main)',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                            >
                                <FaTimes />
                            </button>
                        </div>

                        <div style={{ position: 'relative', background: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '220px', maxHeight: '300px' }}>
                            <img
                                src={activeGallery.images[activeGallery.index]}
                                alt={`${activeGallery.title} ${activeGallery.index + 1}`}
                                style={{ maxWidth: '100%', maxHeight: '300px', objectFit: 'contain', display: 'block' }}
                            />
                            {activeGallery.images.length > 1 && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setActiveGallery(prev => prev ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length } : null)}
                                        aria-label="Previous image"
                                        style={{
                                            position: 'absolute',
                                            left: '12px',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            width: '40px',
                                            height: '40px',
                                            borderRadius: '50%',
                                            border: 'none',
                                            background: 'rgba(15, 23, 42, 0.82)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center'
                                        }}
                                    >
                                        <FaChevronLeft />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveGallery(prev => prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null)}
                                        aria-label="Next image"
                                        style={{
                                            position: 'absolute',
                                            right: '12px',
                                            top: '50%',
                                            transform: 'translateY(-50%)',
                                            width: '40px',
                                            height: '40px',
                                            borderRadius: '50%',
                                            border: 'none',
                                            background: 'rgba(15, 23, 42, 0.82)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center'
                                        }}
                                    >
                                        <FaChevronRight />
                                    </button>
                                </>
                            )}
                        </div>

                        {activeGallery.images.length > 1 && (
                            <div style={{
                                display: 'flex',
                                gap: '0.6rem',
                                padding: '0.85rem 1.25rem',
                                overflowX: 'auto',
                                borderTop: '1px solid var(--glass-border)'
                            }}>
                                {activeGallery.images.map((imgUrl, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setActiveGallery(prev => prev ? { ...prev, index: idx } : null)}
                                        style={{
                                            padding: 0,
                                            borderRadius: '8px',
                                            overflow: 'hidden',
                                            border: idx === activeGallery.index ? '2px solid #FCCA26' : '1px solid var(--glass-border)',
                                            background: 'transparent',
                                            cursor: 'pointer',
                                            flexShrink: 0,
                                            width: '72px',
                                            height: '52px'
                                        }}
                                    >
                                        <img src={imgUrl} alt={`Thumbnail ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ClubCellEventsTable;
