import nssOfficialLogo from '../assets/nss_official_logo.svg';
import defaultClubLogo from '../assets/club_logo_gen.webp';

export { nssOfficialLogo, defaultClubLogo };

export const NSS_ABOUT_TEXT =
    "The National Service Scheme (NSS) at EASA College of Engineering and Technology is a Ministry of Youth Affairs & Sports initiative dedicated to developing students' personality and civic character through voluntary community service.\n" +
    'Guided by the motto "Not Me, But You", our student volunteers actively lead rural village adoption, Swachh Bharat cleanliness drives, blood donation camps, environmental conservation, and public health awareness programs.\n' +
    'Through regular social outreach and annual special camps, NSS instills compassionate leadership, empathy, and nation-building skills among young engineers.';

export const DEFAULT_CLUBS = [
    {
        id: 1,
        slug: '0s-1s-club',
        name: '0s & 1s Club',
        category: 'Club',
        order: 1,
        description: 'Encouraging curiosity, research, and innovation through experiments, projects, exhibitions, and scientific discussions.',
        activities: [
            'Science fairs and exhibitions',
            'Research talks and workshops',
            'Innovation challenges'
        ],
        events: []
    },
    {
        id: 2,
        key: 'mad',
        slug: 'mad-club',
        name: 'Mobile App Development Club (MAD Club)',
        category: 'Club',
        order: 2,
        badge: "Freshers' Induction 2026",
        tagline: 'IMAGINE • DESIGN • DEVELOP • DEPLOY',
        description: 'A student-led club training every branch, every skill level, to build real mobile apps — from your very first idea to a published launch.',
        registrationLink: 'https://docs.google.com/forms/u/4/d/e/1FAIpQLSea-CcfzHVk2gKZwvak-4JOHdetzzT8uEjlk0TYFLil4hdFWA/viewform?usp=header',
        activities: [
            'Skills-First 3-Phase Roadmap (Aug 2026 - Apr 2027)',
            'No-Code to MVP Series (FlutterFlow & Adalo)',
            'Beginner Flutter & Kotlin Mentored Tracks',
            'Campus Problem Ideathon & Hackathons (HACKASTORM)',
            'AI-Powered Mobile Apps & Mobile Innovation Expo',
            'Code & Coffee weekly peer sessions'
        ],
        events: []
    },
    {
        id: 3,
        slug: 'entrepreneurship-development-club',
        name: 'Entrepreneurship Development Club',
        category: 'Club',
        order: 3,
        description: 'Empowering future entrepreneurs and business leaders with practical knowledge and skills.',
        activities: [
            'Startup ideation sessions',
            'Guest lectures from industry experts',
            'Business plan competitions'
        ],
        events: []
    },
    {
        id: 4,
        slug: 'music-dance-club',
        name: 'Music & Dance Club (Thandava Raaga)',
        category: 'Club',
        order: 4,
        description: 'Vibrant space for creativity and expression, bringing together individuals passionate about rhythm, movement, and melody.',
        activities: [
            'Dance practice sessions (classical, folk, and contemporary)',
            'Music training and jam sessions (vocal and instrumental)',
            'Stage performances for cultural and institutional events',
            'Choreography and music composition workshops',
            'Talent showcases and inter-club competitions',
            'Celebration of cultural and festive occasions'
        ],
        events: []
    },
    {
        id: 5,
        slug: 'fine-arts-club',
        name: 'Fine Arts Club (Dream Weavers)',
        category: 'Club',
        order: 5,
        description: 'Encouraging creativity and artistic expression by providing a platform for individuals to explore, learn, and showcase their talents in visual and creative arts.',
        activities: [
            'Drawing, painting, and sketching sessions',
            'Craft and design workshops',
            'Art exhibitions and displays',
            'Poster-making and collage activities',
            'Rangoli and mural art',
            'Participation in art competitions and cultural events'
        ],
        events: []
    },
    {
        id: 6,
        slug: 'oratory-club',
        name: 'Oratory Club',
        category: 'Club',
        order: 6,
        description: 'Enhancing communication, critical thinking, and public speaking skills.',
        activities: [
            'Debates and group discussions',
            'Creative writing sessions',
            'Poetry slams and storytelling'
        ],
        events: []
    },
    {
        id: 7,
        slug: 'tamil-mandram-club',
        name: 'Tamil Mandram Club',
        category: 'Club',
        order: 7,
        description: 'Dedicated to promoting the richness of the Tamil language, literature, and culture.',
        activities: [
            'Tamil debates and speech competitions',
            'Poetry recitation and creative writing',
            'Drama, skits, and storytelling',
            'Celebration of Tamil festivals and cultural days',
            'Quiz programs on Tamil language and literature',
            'Reading and discussion of classical and modern Tamil works'
        ],
        events: []
    },
    {
        id: 8,
        slug: 'photography-media-club',
        name: 'Photography & Media Club (Shutter Stories)',
        category: 'Club',
        order: 8,
        description: 'Capturing moments and telling stories through visual and digital media.',
        activities: [
            'Photography walks',
            'Media coverage of events',
            'Editing and design workshops'
        ],
        events: []
    },
    {
        id: 9,
        slug: 'eco-evolve-club',
        name: 'Eco Evolve Club',
        category: 'Club',
        order: 9,
        description: 'Promoting sustainability and environmental responsibility.',
        activities: [
            'Tree plantation drives',
            'Clean-up campaigns',
            'Awareness programs on climate change'
        ],
        events: []
    },
    {
        id: 10,
        slug: 'gender-champions-club',
        name: 'Gender Champions Club',
        category: 'Club',
        order: 10,
        description: 'Advocating gender equality, inclusivity, and social justice.',
        activities: [
            'Gender sensitization workshops',
            'Awareness campaigns',
            'Panel discussions and community outreach'
        ],
        events: []
    },
    {
        id: 11,
        slug: 'aura-club',
        name: 'Aura Club',
        category: 'Club',
        order: 11,
        description: 'Focusing on mental, emotional, and physical well-being.',
        activities: [
            'Mental health awareness sessions',
            'Meditation and mindfulness workshops',
            'Stress management programs'
        ],
        events: []
    },
    {
        id: 12,
        slug: 'rovers-rangers-club',
        name: 'Rovers & Rangers Club',
        category: 'Club',
        order: 12,
        description: 'Inspiring compassion and community engagement through service.',
        activities: [
            'Volunteering programs',
            'Community development initiatives',
            'Charity and relief drives'
        ],
        events: []
    },
    {
        id: 13,
        key: 'nss',
        slug: 'nss',
        name: 'NSS',
        category: 'Club',
        order: 13,
        tagline: 'NOT ME, BUT YOU',
        logo: nssOfficialLogo,
        description: NSS_ABOUT_TEXT,
        activities: [
            'Social awareness & literacy drives',
            'Rural village adoption & development camps',
            'Blood donation, tree plantation & national service initiatives'
        ],
        events: []
    }
];

export const DEFAULT_CELLS = [
    { slug: 'edc-cell', name: 'Entrepreneurship Development Cell (EDC)', category: 'Cell', order: 101, description: 'Cultivates an entrepreneurial ecosystem by providing mentorship, ideation workshops, incubation guidance, and industry networking.', events: [] },
    { slug: 'cpdt-cell', name: 'Centre for Professional Development and Training Cell (CPDT Cell)', category: 'Cell', order: 102, description: 'Promotes continuous professional growth, FDPs, workshops, and competency development among faculty, staff, and students.', events: [] },
    { slug: 'complaint-redressal-cell', name: 'Complaint & Redressal Cell', category: 'Cell', order: 103, description: 'Provides students with a transparent, fair, and efficient mechanism to address academic and campus concerns.', events: [] },
    { slug: 'higher-education-cell', name: 'Higher Education Cell', category: 'Cell', order: 104, description: 'Guides students toward postgraduate admissions, competitive exams (GATE, GRE, CAT), and global university pathways.', events: [] },
    { slug: 'ipr-cell', name: 'Intellectual Property Rights Cell (IPR Cell)', category: 'Cell', order: 105, description: 'Supports faculty and student innovators with patent drafting, copyright filing, trademark awareness, and IP commercialization.', events: [] },
    { slug: 'drug-free-campus-cell', name: 'Drug-Free Campus', category: 'Cell', order: 106, description: 'Promotes student health, awareness campaigns, and a strict drug-free, supportive campus environment.', events: [] },
    { slug: 'anti-ragging-cell', name: 'Anti-Ragging Cell', category: 'Cell', order: 107, description: 'Maintains a zero-tolerance anti-ragging policy with continuous campus vigilance, student orientation, and helpline support.', events: [] },
    { slug: 'women-grievance-redressal-cell', name: 'Women Grievance Redressal Cell', category: 'Cell', order: 108, description: 'Dedicated to safeguarding the rights, safety, gender equality, and overall well-being of women students and employees.', events: [] }
];

export const normalizeEventImageList = (event = {}) => {
    if (Array.isArray(event.images) && event.images.length > 0) {
        return event.images.map(img => String(img || '').trim()).filter(Boolean);
    }
    if (Array.isArray(event.photos) && event.photos.length > 0) {
        return event.photos
            .map(p => (typeof p === 'string' ? p.trim() : String(p?.src || p?.url || p?.image || '').trim()))
            .filter(Boolean);
    }
    if (event.image && String(event.image).trim()) {
        return [String(event.image).trim()];
    }
    return [];
};

export const normalizeClubCellKey = (val = '') => String(val || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '')
    .trim();

export const isNssItem = (item = {}) => {
    const slug = String(item?.slug || '').toLowerCase();
    const name = String(item?.name || '').trim().toUpperCase();
    return slug === 'nss' || name === 'NSS' || name.includes('NATIONAL SERVICE SCHEME');
};

export const resolveClubCellLogos = (item = {}) => {
    const customPrimary = String(item?.logo || '').trim();
    const extraList = Array.isArray(item?.logos)
        ? item.logos.map(l => String(l || '').trim()).filter(Boolean)
        : [];

    const fallback = isNssItem(item) ? nssOfficialLogo : defaultClubLogo;
    const primaryLogo = customPrimary || extraList[0] || fallback;
    const additionalLogos = extraList.filter(url => url && url !== primaryLogo);

    return { primaryLogo, additionalLogos };
};

export const mergeClubCellsWithDb = (defaults = [], dbItems = []) => {
    const dbArr = Array.isArray(dbItems) ? dbItems : [];
    const matchedDbIds = new Set();

    const merged = defaults.map(def => {
        const defSlugKey = normalizeClubCellKey(def.slug);
        const defNameKey = normalizeClubCellKey(def.name);
        const dbMatch = dbArr.find(db => {
            if (!db) return false;
            const dbSlugKey = normalizeClubCellKey(db.slug);
            const dbNameKey = normalizeClubCellKey(db.name);
            return (
                (defSlugKey && dbSlugKey === defSlugKey) ||
                (defNameKey && dbNameKey === defNameKey)
            );
        });

        if (!dbMatch) return { ...def };
        if (dbMatch._id) matchedDbIds.add(String(dbMatch._id));

        return {
            ...def,
            ...dbMatch,
            id: def.id || dbMatch._id || dbMatch.slug,
            key: def.key || dbMatch.slug,
            logo: dbMatch.logo || def.logo || '',
            logos: Array.isArray(dbMatch.logos) && dbMatch.logos.length > 0 ? dbMatch.logos : (def.logos || []),
            description: (dbMatch.description && dbMatch.description.trim()) ? dbMatch.description : def.description,
            activities: Array.isArray(dbMatch.activities) && dbMatch.activities.length > 0 ? dbMatch.activities : (def.activities || []),
            events: Array.isArray(dbMatch.events) ? dbMatch.events : (def.events || [])
        };
    });

    // Include custom items created in DB that are not in the static defaults
    dbArr.forEach(db => {
        if (!db || (db._id && matchedDbIds.has(String(db._id)))) return;
        const alreadyExists = merged.some(m =>
            normalizeClubCellKey(m.slug) === normalizeClubCellKey(db.slug) ||
            normalizeClubCellKey(m.name) === normalizeClubCellKey(db.name)
        );
        if (!alreadyExists) {
            merged.push({
                ...db,
                id: db._id || db.slug,
                key: db.slug
            });
        }
    });

    return merged
        .filter(item => item.isActive !== false)
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
};
