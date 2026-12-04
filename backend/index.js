require('dotenv').config({ quiet: true });
const dns = require('dns');

// Fix for Node.js c-ares DNS resolution issues on Windows/VPNs where loopback (127.0.0.1) or local DNS fails querySrv
try {
    const servers = dns.getServers();
    if (!servers || servers.length === 0 || servers.includes('127.0.0.1')) {
        dns.setServers([['8', '8', '8', '8'].join('.'), ['1', '1', '1', '1'].join('.')]);
    }
} catch (e) {
    // Keep default if setServers is unavailable
}

const express = require('express');
const cors = require('cors');
const path = require('path');
const mongoose = require('mongoose');
const crypto = require('crypto');

// Import auth routes
const { router: authRouter } = require('./routes/auth');
// Import outcomes routes
const { router: outcomesRouter, setProgramOutcomeModel } = require('./routes/outcomes');
// Import departments routes
const departmentsRouter = require('./routes/departments');
// Import route documentation & API explorer
const { router: docsRouter, routesCatalog } = require('./routes/docs');
// Import certificate collection routes
const { router: certificatesRouter } = require('./routes/certificates');

const {
    Faculty, FacultyStat, NewsEvent, HeroSlide, GalleryEvent, GalleryImage,
    PlacementPartner, ManagementMember, Program, Admission, Session,
    MissionVision, CoreBelief, UGCourse, Department, Resource, PageContent,
    ResearchItem, Career, JobApplication, LifeOfEASA, InstituteMilestone,
    Institution, Infrastructure, Sustainability, CommunityOutreach, Alumni,
    Enquiry, TickerAlert, LibraryData, Scholarship, PopupAlert, PlacementPage,
    VideoGallery, Grievance, VirtualTour, PageHero, Sport, Moment, Advice,
    FestPage, User, ProgramOutcome, Counseling, StartupPitch, PacFeedback,
    PartnerConnect, NewsletterSubscriber, DepartmentLab, InstagramMedia,
    SdgItem, ClubCell
} = require('./models/Schemas');



const app = express();
app.disable('x-powered-by');

const helmet = require('helmet');
app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));

const compression = require('compression');
app.use(compression({
    level: 6,
    threshold: 1024
}));

// Standard HTTP Security Headers & Defense in Depth
const setSecurityHeaders = (res) => {
    res.removeHeader('X-Powered-By');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://images.unsplash.com https://*.cloudinary.com https://res.cloudinary.com https://*.amazonaws.com https://*.s3.amazonaws.com https://easa-college.s3.eu-north-1.amazonaws.com https://assets.aceternity.com https://img.youtube.com https://i.ytimg.com https://*.google.com https://*.googleapis.com https://*.gstatic.com; connect-src 'self' https: wss: http:; frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://maps.google.com https://www.google.com; media-src 'self' data: blob: https://*.amazonaws.com https://easa-college.s3.eu-north-1.amazonaws.com https://*.cloudinary.com https://res.cloudinary.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests;");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('X-XSS-Protection', '1; mode=block');
};

app.use((req, res, next) => {
    setSecurityHeaders(res);
    
    // Smart Cache-Control headers:
    // Only disable cache for mutations, authenticated routes, or admin/sensitive endpoints
    const isSensitive = req.method !== 'GET' ||
        req.path.startsWith('/api/auth') ||
        req.path.startsWith('/api/users') ||
        req.path.startsWith('/api/certificates') ||
        req.path.includes('/export') ||
        req.path.startsWith('/api/job-applications') ||
        req.path.startsWith('/api/faculty') ||
        req.path.startsWith('/api/news-events') ||
        req.path.startsWith('/api/clubs-cells') ||
        (req.path.startsWith('/api/departments') && (
            req.path.includes('/gallery') ||
            req.path.includes('/events') ||
            req.path.includes('/labs') ||
            req.path.includes('/mou')
        ));

    if (isSensitive) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    } else if (req.path.startsWith('/api/')) {
        // Public GET endpoints benefit from browser/CDN caching and 304 validation
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    }
    next();
});

const port = process.env.PORT || 5000;
const BASE_URL = process.env.BASE_URL;
let isConnected = false;

if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_BUCKET_NAME) {
    console.log(`📦 AWS S3 connected (${process.env.AWS_REGION || 'default'})`);
}


app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
const multer = require('multer');
const { uploadS3 } = require('./config/s3');
const { transporter, sendEmail } = require('./config/email');
const fs = require('fs');

// Ensure upload directory exists
const uploadDir = path.join(__dirname, 'public/images');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// --- Local Storage Setup ---
const isAwsStorageConfigured = () => Boolean(
    process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_BUCKET_NAME
);

const getUploadedFileUrl = (req, file) => {
    if (!file) return '';
    if (isAwsStorageConfigured() && file.location) {
        return file.location;
    }
    const protocol = req.protocol;
    const host = req.get('host');
    const url = `${protocol}://${host}/images/${file.filename}`;
    if (!isAwsStorageConfigured()) {
        console.warn("WARN: Image uploaded locally (AWS credentials missing). URL:", url);
    }
    return url;
};

const upload = multer({
    storage: multer.diskStorage({
        destination: function (req, file, cb) {
            cb(null, uploadDir);
        },
        filename: function (req, file, cb) {
            // Use randomUUID to avoid Unix timestamp disclosure
            const uniqueSuffix = crypto.randomUUID();
            // Sanitize filename to remove special chars
            const cleanName = file.originalname.replace(/[^a-zA-Z0-9.]/g, "_");
            cb(null, `${uniqueSuffix}-${cleanName}`);
        }
    }),
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit
});


// Debug Route to check config status (Securely)
app.get('/api/debug-config', (req, res) => {
    res.json({
        storage: isAwsStorageConfigured() ? 's3' : 'local',
        upload_dir_exists: fs.existsSync(uploadDir)
    });
});

// Wrapped Upload Route with Error Handling
app.post('/api/upload', (req, res) => {
    const uploadMiddleware = isAwsStorageConfigured() ? uploadS3.single('image') : upload.single('image');

    uploadMiddleware(req, res, (err) => {
        if (err) {
            console.error("Upload Error:", err);
            return res.status(500).json({
                error: 'Upload Failed',
                details: err.message
            });
        }

        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const fileUrl = getUploadedFileUrl(req, req.file);
        res.json({ url: fileUrl });
    });
});


app.use('/images', express.static(path.join(__dirname, 'public/images'), {
    setHeaders: (res) => {
        setSecurityHeaders(res);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
}));
app.use('/docs', express.static(path.join(__dirname, 'public/docs'), {
    setHeaders: (res) => {
        setSecurityHeaders(res);
        res.setHeader('Cache-Control', 'public, max-age=86400');
    }
}));

// Register routes
app.use('/api/auth', authRouter);
app.use('/api/outcomes', outcomesRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/certificates', certificatesRouter);
app.use('/api', docsRouter);

// Convenient alias redirects for route documentation
app.get('/api-docs', (req, res) => res.redirect('/api/docs'));
app.get('/docs/api', (req, res) => res.redirect('/api/docs'));
app.get('/docs', (req, res, next) => {
    // If browsing /docs or /docs/ directly, redirect to the interactive docs
    if (req.path === '/' || req.path === '') {
        return res.redirect('/api/docs');
    }
    next();
});

app.get('/', (req, res) => {
    if (req.headers.accept?.includes('text/html')) {
        return res.redirect('/api/docs');
    }
    res.json({
        service: "EASA College Backend API",
        status: "online",
        health: "/health",
        apiHealth: "/api/health",
        docs: "/api/docs",
        routes: "/api/routes"
    });
});

// --- Authentication ---
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'easaadmin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'easa@7205';
const JWT_SECRET = process.env.JWT_SECRET || 'secret_key';
const jwt = require('jsonwebtoken');

// Setup Password Hashing Helpers
const hashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
    return `${salt}:${hash}`;
};

const verifyPassword = (password, storedHash) => {
    if (storedHash && storedHash.includes(':')) {
        const [salt, key] = storedHash.split(':');
        const hash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
        return key === hash;
    }
    // Check if simple SHA-256 match
    const sha256Hash = crypto.createHash('sha256').update(password).digest('hex');
    if (sha256Hash === storedHash) {
        return true;
    }
    // Legacy plain text check
    return password === storedHash;
};


app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    console.log(`Login attempt for: ${username}`);

    try {
        if (!isConnected) return res.status(503).json({ error: "Database not connected" });

        const user = await User.findOne({ $or: [{ username }, { email: username }] });

        // Check if user exists and verify password (legacy typo alias only before Admin customizes password)
        const marksheetAliasOk = !user?.passwordUpdatedByAdmin && user && user.username === 'marksheet' && (password === 'marksheet@7205' || password === 'markseet@7205');
        if (user && (verifyPassword(password, user.password) || marksheetAliasOk)) {
            if (!['admin', 'superadmin'].includes(String(user.role || '').toLowerCase()) && user.isApproved === false) {
                return res.status(403).json({ success: false, message: 'Account is pending admin approval' });
            }
            console.log("Password matched. Generating token...");
            const token = jwt.sign(
                { role: user.role, username: user.username, id: user._id, portalKey: user.portalKey || '' },
                JWT_SECRET,
                { expiresIn: '30d' }
            );
            res.json({
                success: true,
                token,
                user: { id: user._id, username: user.username, role: user.role, portalKey: user.portalKey || '', department: user.department || '' }
            });
        } else {
            console.warn("Invalid login credentials.");
            res.status(401).json({ success: false, message: 'Invalid username or password' });
        }
    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ error: "Internal Server Error" });
    }
});


// --- In-Memory Caching Layer with TTL & Pattern Invalidation ---
// This significantly speeds up read operations by avoiding DB hits for frequent requests.
const memoryCache = new Map();

const getCache = (key) => {
    const item = memoryCache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
        memoryCache.delete(key);
        return null;
    }
    return item.data;
};

const setCache = (key, data, ttlSeconds = 300) => {
    // 5 minutes default TTL
    memoryCache.set(key, {
        data,
        expiresAt: Date.now() + (ttlSeconds * 1000)
    });
};

const clearCache = (prefixOrKey) => {
    if (!prefixOrKey) {
        memoryCache.clear();
        console.log("All cache cleared.");
        return;
    }
    for (const key of memoryCache.keys()) {
        if (key === prefixOrKey || key.startsWith(prefixOrKey)) {
            memoryCache.delete(key);
            console.log(`Cache cleared for: ${key}`);
        }
    }
};

// Helper middleware or wrapper could be used, but applying directly for clarity
// --- JWT Verification Middleware ---
const verifyToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'No token provided' });
    }

    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) {
            console.error("Token verification failed:", err.message);
            return res.status(403).json({ error: 'Invalid or expired token' });
        }
        req.user = decoded;
        next();
    });
};

const isAdminRoleValue = (role) => ['admin', 'superadmin'].includes(String(role || '').toLowerCase().trim());
const SCOPED_SUB_PORTAL_KEYS = new Set(['admissions_admin', 'careers_admin', 'ug_admin', 'pg_admin', 'coe_marksheet']);

const requireAdmin = async (req, res, next) => {
    const tokenPortal = String(req.user?.portalKey || '').toLowerCase().trim();
    const uid = req.user?.userId || req.user?.id || req.user?._id;
    let dbUser = null;
    if (uid) {
        try {
            dbUser = await User.findById(uid).select('role portalKey').lean();
        } catch {
            dbUser = null;
        }
    }

    const effectiveRole = dbUser?.role || req.user?.role;
    const effectivePortalKey = String(dbUser?.portalKey || tokenPortal || '').toLowerCase().trim();

    if (
        isAdminRoleValue(effectiveRole) &&
        (!effectivePortalKey || !SCOPED_SUB_PORTAL_KEYS.has(effectivePortalKey))
    ) {
        return next();
    }
    if (String(effectiveRole || '').toLowerCase().trim() === 'superadmin') {
        return next();
    }
    return res.status(403).json({ error: 'Only Master Administrators can manage users and passwords' });
};

// --- User Management Routes ---
app.get('/api/users', verifyToken, requireAdmin, async (req, res) => {
    try {
        const users = await User.find().select('-password').sort({ createdAt: -1 });
        res.json(users);
    } catch (err) {
        console.error("Fetch users error:", err);
        res.status(500).json({ error: "Failed to fetch users" });
    }
});

app.get('/api/users/me', verifyToken, async (req, res) => {
    try {
        const uid = req.user.userId || req.user.id;
        const user = await User.findById(uid).select('-password');
        if (!user) return res.status(404).json({ error: "User not found" });
        res.json(user);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch profile" });
    }
});

app.post('/api/users', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { username, email, password, role, name, department, phone, employeeId, studentId, isApproved, portalKey } = req.body;
        const cleanUsername = String(username || '').trim();
        if (!cleanUsername || !password || String(password).trim() === '') {
            return res.status(400).json({ error: "Username and password required" });
        }

        const cleanEmail = String(email || '').trim() || `${cleanUsername.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@easacollege.com`;
        const existing = await User.findOne({ $or: [{ username: cleanUsername }, { email: cleanEmail }] });
        if (existing) return res.status(400).json({ error: "Username or email already exists" });

        const newUser = new User({
            username: cleanUsername,
            email: cleanEmail,
            password: hashPassword(password),
            role: role || 'admin',
            portalKey: String(portalKey || '').trim() || undefined,
            name: String(name || '').trim() || undefined,
            department: String(department || '').trim() || undefined,
            phone: String(phone || '').trim() || undefined,
            employeeId: String(employeeId || '').trim() || undefined,
            studentId: String(studentId || '').trim() || undefined,
            isApproved: isApproved !== undefined ? Boolean(isApproved) : true,
            passwordUpdatedByAdmin: true
        });
        await newUser.save();
        const userResponse = newUser.toObject();
        delete userResponse.password;
        res.json({ success: true, data: userResponse });
    } catch (err) {
        console.error("User creation error:", err);
        res.status(500).json({ error: err.message || "Failed to create user" });
    }
});

// Assign a single default/custom password across all users, a specific role, or selected users (Admin only)
app.post('/api/users/bulk-password', verifyToken, requireAdmin, async (req, res) => {
    try {
        const { password, scope = 'all', role, userIds, excludeCurrentUser = false } = req.body || {};
        if (!password || String(password).trim().length < 4) {
            return res.status(400).json({ error: 'Password must be at least 4 characters long' });
        }

        const currentUid = String(req.user?.userId || req.user?.id || '');
        const filter = {};

        if (scope === 'selected') {
            if (!Array.isArray(userIds) || userIds.length === 0) {
                return res.status(400).json({ error: 'Please select at least one user' });
            }
            const filteredIds = excludeCurrentUser && currentUid
                ? userIds.filter(id => String(id) !== currentUid)
                : userIds;
            if (filteredIds.length === 0) {
                return res.status(400).json({ error: 'No target users selected' });
            }
            filter._id = { $in: filteredIds };
        } else if (scope === 'role') {
            const cleanRole = String(role || '').trim().toLowerCase();
            if (!cleanRole) {
                return res.status(400).json({ error: 'Role is required for role-based password update' });
            }
            filter.role = cleanRole;
            if (excludeCurrentUser && currentUid) {
                filter._id = { $ne: currentUid };
            }
        } else {
            if (excludeCurrentUser && currentUid) {
                filter._id = { $ne: currentUid };
            }
        }

        const result = await User.updateMany(filter, {
            $set: {
                password: hashPassword(password),
                passwordUpdatedByAdmin: true,
                updatedAt: new Date()
            }
        });

        res.json({
            success: true,
            matchedCount: result.matchedCount || 0,
            modifiedCount: result.modifiedCount || 0,
            message: `Password updated for ${result.modifiedCount || 0} login(s)`
        });
    } catch (err) {
        console.error('Bulk password update error:', err);
        res.status(500).json({ error: err.message || 'Failed to update passwords' });
    }
});

app.delete('/api/users/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        // Prevent deleting the last admin
        const [count, userToDelete] = await Promise.all([
            User.countDocuments({ role: { $in: ['admin', 'superadmin'] } }),
            User.findById(req.params.id)
        ]);

        if (userToDelete && ['admin', 'superadmin'].includes(userToDelete.role) && count <= 1) {
            return res.status(400).json({ error: "Cannot delete the last admin user" });
        }

        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (err) {
        console.error("Delete user error:", err);
        res.status(500).json({ error: "Failed to delete user" });
    }
});

const buildUserUpdatePayload = (body = {}) => {
    const allowedFields = ['username', 'email', 'role', 'portalKey', 'name', 'department', 'phone', 'employeeId', 'studentId', 'isApproved'];
    const updateData = { updatedAt: new Date() };

    allowedFields.forEach((field) => {
        if (body[field] !== undefined) {
            if (field === 'isApproved') {
                updateData.isApproved = Boolean(body[field]);
            } else {
                const val = typeof body[field] === 'string' ? body[field].trim() : body[field];
                if (field === 'username' || field === 'email' || field === 'role') {
                    if (!val) {
                        const err = new Error(`${field} cannot be empty`);
                        err.status = 400;
                        throw err;
                    }
                    updateData[field] = val;
                } else {
                    updateData[field] = val;
                }
            }
        }
    });

    if (body.password && String(body.password).trim() !== '') {
        if (String(body.password).trim().length < 4) {
            const err = new Error('Password must be at least 4 characters long');
            err.status = 400;
            throw err;
        }
        updateData.password = hashPassword(body.password);
        updateData.passwordUpdatedByAdmin = true;
    }

    return updateData;
};

const ensureUniqueUsernameEmailForUser = async (userId, { username, email }) => {
    const orClauses = [];
    if (username) orClauses.push({ username });
    if (email) orClauses.push({ email });
    if (orClauses.length === 0) return;

    const conflict = await User.findOne({
        _id: { $ne: userId },
        $or: orClauses
    });
    if (conflict) {
        const field = username && conflict.username === username ? `Username "${username}"` : `Email "${email}"`;
        const err = new Error(`${field} is already assigned to another login.`);
        err.status = 400;
        throw err;
    }
};

// Batch-update multiple users' usernames, passwords, roles, and departments from the single-page Admin view
app.post('/api/users/bulk-update', verifyToken, requireAdmin, async (req, res) => {
    try {
        const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
        if (updates.length === 0) {
            return res.status(400).json({ error: 'No user changes submitted.' });
        }

        const seenUsernames = new Set();
        const prepared = [];

        for (const item of updates) {
            if (!item || !item._id) {
                return res.status(400).json({ error: 'Each update entry requires a user _id.' });
            }
            const payload = buildUserUpdatePayload(item);
            if (payload.username) {
                const lower = payload.username.toLowerCase();
                if (seenUsernames.has(lower)) {
                    return res.status(400).json({ error: `Duplicate username "${payload.username}" in batch update.` });
                }
                seenUsernames.add(lower);
            }
            await ensureUniqueUsernameEmailForUser(item._id, payload);
            prepared.push({ _id: item._id, payload });
        }

        const updatedUsers = [];
        for (const entry of prepared) {
            const updated = await User.findByIdAndUpdate(
                entry._id,
                { $set: entry.payload },
                { new: true }
            ).select('-password');
            if (updated) updatedUsers.push(updated);
        }

        res.json({
            success: true,
            updatedCount: updatedUsers.length,
            data: updatedUsers,
            message: `Saved changes for ${updatedUsers.length} login(s).`
        });
    } catch (err) {
        console.error('Bulk user update error:', err);
        res.status(err.status || 500).json({ error: err.message || 'Failed to save user changes' });
    }
});

app.put('/api/users/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        const updateData = buildUserUpdatePayload(req.body);
        await ensureUniqueUsernameEmailForUser(req.params.id, updateData);
        const user = await User.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true }).select('-password');
        if (!user) return res.status(404).json({ error: "User not found" });
        res.json({ success: true, data: user });
    } catch (err) {
        console.error("Update user error:", err);
        res.status(err.status || 500).json({ error: err.message || "Failed to update user" });
    }
});

app.patch('/api/users/:id', verifyToken, requireAdmin, async (req, res) => {
    try {
        const updateData = buildUserUpdatePayload(req.body);
        await ensureUniqueUsernameEmailForUser(req.params.id, updateData);
        const user = await User.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true }).select('-password');
        if (!user) return res.status(404).json({ error: "User not found" });
        res.json({ success: true, data: user });
    } catch (err) {
        console.error("Patch user error:", err);
        res.status(err.status || 500).json({ error: err.message || "Failed to update user" });
    }
});

// --- Admission Routes ---

app.get('/api/admissions/export', verifyToken, async (req, res) => {
    try {
        const admissions = await Admission.find().sort({ createdAt: -1 });

        const fields = ['name', 'email', 'phone', 'course', 'community', 'district', 'state', 'status', 'createdAt', 'dob', 'gender', 'fatherName', 'motherName', 'address', 'pincode', 'aadhaar', 'sslcMark', 'hscMark'];
        const csvHeader = fields.join(',') + '\n';

        const csvRows = admissions.map(row => {
            return fields.map(field => {
                let val = row[field] || '';
                // Handle dates
                if (val instanceof Date) val = val.toISOString().split('T')[0];
                // Escape commas and quotes
                val = String(val).replace(/"/g, '""');
                return `"${val}"`;
            }).join(',');
        });

        const csvString = csvHeader + csvRows.join('\n');

        res.header('Content-Type', 'text/csv');
        res.attachment('admissions_list.csv');
        res.send(csvString);

    } catch (err) {
        console.error("Export Error:", err);
        res.status(500).json({ error: "Failed to export admissions" });
    }
});

// -------------------------------

// --- FALLBACK DATA ---
const {
    facultyStatsData,
    newsEventsData,
    heroSlidesData,
    galleryImagesData,
    placementPartnersData,
    managementTeamData,
    programsData,
    missionVisionData,
    coreBeliefsData,
    ugCoursesData,
    pgCoursesData,
    departmentsData,
    researchCoursesData,
    researchItemsData,
    careersData,
    pagesData,
    tickerAlertsData,
    institutionData,
    infrastructureData,
    sustainabilityData,
    communityOutreachData,
    scholarshipsData,
    placementPageData,
    sportsData,
    resourcesData,
    sdgsData
} = require('./data');

// --- Instagram Media Endpoints ---
app.get('/api/instagram-media', async (req, res) => {
    try {
        let items = [];
        if (isConnected) {
            items = await InstagramMedia.find().sort({ order: 1, createdAt: -1 });
        }
        res.json(items);
    } catch (err) {
        console.error("Fetch Instagram media error:", err);
        res.status(500).json({ error: "Failed to fetch Instagram media" });
    }
});

app.post('/api/instagram-media', verifyToken, async (req, res) => {
    try {
        const { shortcode, mediaType, title, caption, thumbnail, likes, views, comments, audioTrack, category, date, url, order } = req.body;
        if (!shortcode) return res.status(400).json({ error: "Instagram Shortcode or Reel ID required" });

        const cleanShortcode = String(shortcode).replace(/https?:\/\/(www\.)?instagram\.com\/(p|reel|reels)\/([^\/?#&]+).*/, '$3').trim();
        const finalUrl = url || `https://www.instagram.com/reel/${cleanShortcode}/`;

        const newMedia = new InstagramMedia({
            shortcode: cleanShortcode,
            mediaType: mediaType || 'reel',
            title: title || 'EASA College Reel',
            caption: caption || '',
            thumbnail: thumbnail || 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?q=80&w=800&auto=format&fit=crop',
            likes: likes || '1.2K',
            views: views || '25K',
            comments: comments || '45',
            audioTrack: audioTrack || 'Original Audio - easacollege',
            category: category || 'Campus Life',
            date: date || 'Recent',
            url: finalUrl,
            order: order || 0
        });

        await newMedia.save();
        res.json({ success: true, data: newMedia });
    } catch (err) {
        console.error("Save Instagram media error:", err);
        res.status(500).json({ error: "Failed to save Instagram media" });
    }
});

app.delete('/api/instagram-media/:id', verifyToken, async (req, res) => {
    try {
        await InstagramMedia.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (err) {
        console.error("Delete Instagram media error:", err);
        res.status(500).json({ error: "Failed to delete Instagram media" });
    }
});

// Seed Initial Admin User


const seedAdmin = async () => {
    try {
        const masterAdmin = await User.findOne({
            $or: [{ portalKey: 'master_admin' }, { username: ADMIN_USERNAME }]
        });
        const legacyAdmin = ADMIN_USERNAME !== 'admin' ? await User.findOne({ username: 'admin' }) : null;

        if (!masterAdmin && legacyAdmin) {
            legacyAdmin.username = ADMIN_USERNAME;
            legacyAdmin.password = hashPassword(ADMIN_PASSWORD);
            legacyAdmin.role = 'admin';
            legacyAdmin.isApproved = true;
            legacyAdmin.portalKey = 'master_admin';
            await legacyAdmin.save();
        } else if (masterAdmin) {
            let changed = false;
            if (masterAdmin.portalKey !== 'master_admin') {
                masterAdmin.portalKey = 'master_admin';
                changed = true;
            }
            if (!masterAdmin.passwordUpdatedByAdmin && !verifyPassword(ADMIN_PASSWORD, masterAdmin.password)) {
                masterAdmin.password = hashPassword(ADMIN_PASSWORD);
                changed = true;
            }
            if (!['admin', 'superadmin'].includes(masterAdmin.role)) {
                masterAdmin.role = 'admin';
                changed = true;
            }
            if (!masterAdmin.isApproved) {
                masterAdmin.isApproved = true;
                changed = true;
            }
            if (changed) {
                await masterAdmin.save();
            }
            if (legacyAdmin && legacyAdmin._id.toString() !== masterAdmin._id.toString() && legacyAdmin.email === 'admin@easacollege.com') {
                await User.deleteOne({ _id: legacyAdmin._id });
            }
        } else {
            const admin = new User({
                username: ADMIN_USERNAME,
                email: 'admin@easacollege.com',
                password: hashPassword(ADMIN_PASSWORD),
                name: 'Master Administrator',
                role: 'admin',
                portalKey: 'master_admin',
                isApproved: true
            });
            await admin.save();
        }

        // Seed dedicated per-page admin / COE logins cleanly if missing
        const portalAccounts = [
            {
                portalKey: 'pg_admin',
                username: 'pgadmin',
                email: 'pgadmin@easacollege.com',
                password: ADMIN_PASSWORD,
                name: 'PG Syllabus Coordinator',
                role: 'admin',
                department: 'Master of Business Administration'
            },
            {
                portalKey: 'ug_admin',
                username: 'ugadmin',
                email: 'ugadmin@easacollege.com',
                password: ADMIN_PASSWORD,
                name: 'UG Syllabus Coordinator',
                role: 'admin',
                department: 'All UG Departments'
            },
            {
                portalKey: 'admissions_admin',
                username: 'admissionadmin',
                email: 'admissions@easacollege.com',
                password: ADMIN_PASSWORD,
                name: 'Admissions & Enquiries Admin',
                role: 'admin',
                department: 'Admissions Cell'
            },
            {
                portalKey: 'careers_admin',
                username: 'careeradmin',
                email: 'careers@easacollege.com',
                password: ADMIN_PASSWORD,
                name: 'Careers & Recruitment Admin',
                role: 'admin',
                department: 'Human Resources'
            },
            {
                portalKey: 'coe_marksheet',
                username: 'marksheet',
                email: 'marksheet@easacollege.com',
                password: 'marksheet@7205',
                name: 'COE Marksheet & Certificate Admin',
                role: 'coe',
                department: 'Controller of Examinations'
            }
        ];

        for (const acct of portalAccounts) {
            const existing = await User.findOne({
                $or: [{ portalKey: acct.portalKey }, { username: acct.username }]
            });
            if (!existing) {
                const seededUser = new User({
                    portalKey: acct.portalKey,
                    username: acct.username,
                    email: acct.email,
                    password: hashPassword(acct.password),
                    name: acct.name,
                    role: acct.role,
                    department: acct.department,
                    isApproved: true
                });
                await seededUser.save();
            } else {
                let changed = false;
                if (existing.portalKey !== acct.portalKey) {
                    existing.portalKey = acct.portalKey;
                    changed = true;
                }
                if (!existing.isApproved) {
                    existing.isApproved = true;
                    changed = true;
                }
                if (changed) await existing.save();
            }
        }

        // Seed / Synchronize all PG Course HODs with known credentials (hod@departmentname format)
        const pgHODs = [
            {
                portalKey: 'hod_mba',
                username: 'hodmba',
                password: 'hod@mba',
                email: 'hod.mba@ecetonline.com',
                name: 'Dr. S. Saira Banu (MBA HOD)',
                department: 'Master of Business Administration'
            },
            {
                portalKey: 'hod_mecse',
                username: 'hodmecse',
                password: 'hod@mecse',
                email: 'hod.mecse@ecetonline.com',
                name: 'M.E. CSE Coordinator & HOD',
                department: 'me-computer-science-and-engineering'
            },
            {
                portalKey: 'hod_cem',
                username: 'hodcem',
                password: 'hod@cem',
                email: 'hod.cem@ecetonline.com',
                name: 'Construction Engg & Mgmt HOD',
                department: 'construction-engineering-and-management'
            },
            {
                portalKey: 'hod_cs',
                username: 'hodcs',
                password: 'hod@cs',
                email: 'hod.cs@ecetonline.com',
                name: 'Communication Systems HOD',
                department: 'communication-systems'
            },
            {
                portalKey: 'hod_mfg',
                username: 'hodmfg',
                password: 'hod@mfg',
                email: 'hod.mfg@ecetonline.com',
                name: 'Manufacturing Engg HOD',
                department: 'manufacturing-engineering'
            },
            {
                portalKey: 'hod_ped',
                username: 'hodped',
                password: 'hod@ped',
                email: 'hod.ped@ecetonline.com',
                name: 'Power Electronics & Drives HOD',
                department: 'power-electronics-and-drives'
            },
            {
                portalKey: 'hod_se',
                username: 'hodse',
                password: 'hod@se',
                email: 'hod.se@ecetonline.com',
                name: 'Structural Engg HOD',
                department: 'structural-engineering'
            }
        ];

        for (const h of pgHODs) {
            const existing = await User.findOne({
                $or: [{ portalKey: h.portalKey }, { username: h.username }]
            });
            if (!existing) {
                const newHod = new User({
                    portalKey: h.portalKey,
                    username: h.username,
                    email: h.email,
                    password: hashPassword(h.password),
                    name: h.name,
                    role: 'hod',
                    department: h.department,
                    isApproved: true
                });
                await newHod.save();
            } else {
                let changed = false;
                if (existing.portalKey !== h.portalKey) {
                    existing.portalKey = h.portalKey;
                    changed = true;
                }
                if (!existing.isApproved) {
                    existing.isApproved = true;
                    changed = true;
                }
                if (!existing.passwordUpdatedByAdmin && existing.department !== h.department) {
                    existing.department = h.department;
                    changed = true;
                }
                if (changed) await existing.save();
            }
        }
    } catch (err) {
        console.error('Error seeding admin/PG HODs:', err);
    }
};

// --- Database Connection ---
mongoose.connect(process.env.MONGO_URI)
    .then(async () => {
        isConnected = true;
        console.log("🍃 MongoDB connected successfully");
        try {
            await seedAdmin(); // Seed admins first as others might depend on it
            // Parallelize the rest of the initialization
            await Promise.all([
                seedData(),
                fixLegacyUrls(),
                fixProgramLinks()
            ]);
            console.log("✅  Ready to Hack ");
        } catch (err) {
            console.error("Initialization error after connection:", err.message);
        }
    })
    .catch(err => {
        console.error("❌ CRITICAL: MongoDB Connection Failed!", err.message);
        isConnected = false;
    });

// --- Comprehensive Health & System Monitoring Endpoints ---
const getHealthStatus = (req, res) => {
    const dbStates = {
        0: 'disconnected',
        1: 'connected',
        2: 'connecting',
        3: 'disconnecting'
    };
    const readyState = mongoose.connection.readyState;
    const dbStatus = dbStates[readyState] || (isConnected ? 'connected' : 'disconnected');
    const isDbHealthy = readyState === 1 || isConnected;

    const uptimeSec = Math.floor(process.uptime());
    const days = Math.floor(uptimeSec / 86400);
    const hours = Math.floor((uptimeSec % 86400) / 3600);
    const minutes = Math.floor((uptimeSec % 3600) / 60);
    const seconds = uptimeSec % 60;
    const formattedUptime = [
        days > 0 ? `${days}d` : '',
        hours > 0 ? `${hours}h` : '',
        minutes > 0 ? `${minutes}m` : '',
        `${seconds}s`
    ].filter(Boolean).join(' ') || '0s';

    const mem = process.memoryUsage();
    const isAwsConfigured = !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY && process.env.AWS_BUCKET_NAME);

    const healthData = {
        status: isDbHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        uptime: {
            seconds: uptimeSec,
            human: formattedUptime
        },
        database: {
            status: dbStatus,
            readyState: readyState,
            host: mongoose.connection.host || 'cluster0.mongodb.net',
            name: mongoose.connection.name || 'easa-college'
        },
        storage: {
            driver: isAwsConfigured ? 'aws-s3' : 'local-disk',
            bucket: isAwsConfigured ? process.env.AWS_BUCKET_NAME : null,
            region: isAwsConfigured ? (process.env.AWS_REGION || 'eu-north-1') : null
        },
        system: {
            nodeVersion: process.version,
            platform: process.platform,
            pid: process.pid,
            memory: {
                rssMB: Math.round(mem.rss / (1024 * 1024)),
                heapTotalMB: Math.round(mem.heapTotal / (1024 * 1024)),
                heapUsedMB: Math.round(mem.heapUsed / (1024 * 1024)),
                externalMB: Math.round(mem.external / (1024 * 1024))
            }
        },
        apiDocsUrl: '/api/docs',
        routesTotal: routesCatalog?.length || 0,
        version: '1.0.0'
    };

    const statusCode = isDbHealthy || req.query.tolerant === 'true' ? 200 : 503;
    res.status(statusCode).json(healthData);
};

// Mount root and API health endpoints
app.get('/health', getHealthStatus);
app.head('/health', (req, res) => res.status(isConnected ? 200 : 503).end());
app.get('/api/health', getHealthStatus);
app.head('/api/health', (req, res) => res.status(isConnected ? 200 : 503).end());

// Fast lightweight ping endpoints (for load balancers & container orchestrators)
const handlePing = (req, res) => res.json({ status: 'ok', pong: true, time: Date.now() });
app.get('/health/ping', handlePing);
app.get('/api/health/ping', handlePing);

const DEFAULT_CLUBS_CELLS_SEED = [
    { slug: '0s-1s-club', name: '0s & 1s Club', category: 'Club', order: 1, description: 'Encouraging curiosity, research, and innovation through experiments, projects, exhibitions, and scientific discussions.', activities: ['Science fairs and exhibitions', 'Research talks and workshops', 'Innovation challenges'] },
    { slug: 'mad-club', name: 'Mobile App Development Club (MAD Club)', category: 'Club', order: 2, badge: "Freshers' Induction 2026", tagline: 'IMAGINE • DESIGN • DEVELOP • DEPLOY', description: 'A student-led club training every branch, every skill level, to build real mobile apps — from your very first idea to a published launch.', registrationLink: 'https://docs.google.com/forms/u/4/d/e/1FAIpQLSea-CcfzHVk2gKZwvak-4JOHdetzzT8uEjlk0TYFLil4hdFWA/viewform?usp=header', activities: ['Skills-First 3-Phase Roadmap (Aug 2026 - Apr 2027)', 'No-Code to MVP Series (FlutterFlow & Adalo)', 'Beginner Flutter & Kotlin Mentored Tracks', 'Campus Problem Ideathon & Hackathons (HACKASTORM)', 'AI-Powered Mobile Apps & Mobile Innovation Expo', 'Code & Coffee weekly peer sessions'] },
    { slug: 'entrepreneurship-development-club', name: 'Entrepreneurship Development Club', category: 'Club', order: 3, description: 'Empowering future entrepreneurs and business leaders with practical knowledge and skills.', activities: ['Startup ideation sessions', 'Guest lectures from industry experts', 'Business plan competitions'] },
    { slug: 'music-dance-club', name: 'Music & Dance Club (Thandava Raaga)', category: 'Club', order: 4, description: 'Vibrant space for creativity and expression, bringing together individuals passionate about rhythm, movement, and melody.', activities: ['Dance practice sessions (classical, folk, and contemporary)', 'Music training and jam sessions (vocal and instrumental)', 'Stage performances for cultural and institutional events', 'Choreography and music composition workshops', 'Talent showcases and inter-club competitions', 'Celebration of cultural and festive occasions'] },
    { slug: 'fine-arts-club', name: 'Fine Arts Club (Dream Weavers)', category: 'Club', order: 5, description: 'Encouraging creativity and artistic expression by providing a platform for individuals to explore, learn, and showcase their talents in visual and creative arts.', activities: ['Drawing, painting, and sketching sessions', 'Craft and design workshops', 'Art exhibitions and displays', 'Poster-making and collage activities', 'Rangoli and mural art', 'Participation in art competitions and cultural events'] },
    { slug: 'oratory-club', name: 'Oratory Club', category: 'Club', order: 6, description: 'Enhancing communication, critical thinking, and public speaking skills.', activities: ['Debates and group discussions', 'Creative writing sessions', 'Poetry slams and storytelling'] },
    { slug: 'tamil-mandram-club', name: 'Tamil Mandram Club', category: 'Club', order: 7, description: 'Dedicated to promoting the richness of the Tamil language, literature, and culture.', activities: ['Tamil debates and speech competitions', 'Poetry recitation and creative writing', 'Drama, skits, and storytelling', 'Celebration of Tamil festivals and cultural days', 'Quiz programs on Tamil language and literature', 'Reading and discussion of classical and modern Tamil works'] },
    { slug: 'photography-media-club', name: 'Photography & Media Club (Shutter Stories)', category: 'Club', order: 8, description: 'Capturing moments and telling stories through visual and digital media.', activities: ['Photography walks', 'Media coverage of events', 'Editing and design workshops'] },
    { slug: 'eco-evolve-club', name: 'Eco Evolve Club', category: 'Club', order: 9, description: 'Promoting sustainability and environmental responsibility.', activities: ['Tree plantation drives', 'Clean-up campaigns', 'Awareness programs on climate change'] },
    { slug: 'gender-champions-club', name: 'Gender Champions Club', category: 'Club', order: 10, description: 'Advocating gender equality, inclusivity, and social justice.', activities: ['Gender sensitization workshops', 'Awareness campaigns', 'Panel discussions and community outreach'] },
    { slug: 'aura-club', name: 'Aura Club', category: 'Club', order: 11, description: 'Focusing on mental, emotional, and physical well-being.', activities: ['Mental health awareness sessions', 'Meditation and mindfulness workshops', 'Stress management programs'] },
    { slug: 'rovers-rangers-club', name: 'Rovers & Rangers Club', category: 'Club', order: 12, description: 'Inspiring compassion and community engagement through service.', activities: ['Volunteering programs', 'Community development initiatives', 'Charity and relief drives'] },
    {
        slug: 'nss',
        name: 'NSS',
        category: 'Club',
        order: 13,
        tagline: 'NOT ME, BUT YOU',
        description: 'The National Service Scheme (NSS) at EASA College of Engineering and Technology is a Ministry of Youth Affairs & Sports initiative dedicated to developing students\' personality and civic character through voluntary community service.\nGuided by the motto "Not Me, But You", our student volunteers actively lead rural village adoption, Swachh Bharat cleanliness drives, blood donation camps, environmental conservation, and public health awareness programs.\nThrough regular social outreach and annual special camps, NSS instills compassionate leadership, empathy, and nation-building skills among young engineers.',
        activities: ['Social awareness & literacy drives', 'Rural village adoption & development camps', 'Blood donation, tree plantation & national service initiatives']
    },
    { slug: 'edc-cell', name: 'Entrepreneurship Development Cell (EDC)', category: 'Cell', order: 101, description: 'Cultivates an entrepreneurial ecosystem by providing mentorship, ideation workshops, incubation guidance, and industry networking.' },
    { slug: 'cpdt-cell', name: 'Centre for Professional Development and Training Cell (CPDT Cell)', category: 'Cell', order: 102, description: 'Promotes continuous professional growth, FDPs, workshops, and competency development among faculty, staff, and students.' },
    { slug: 'complaint-redressal-cell', name: 'Complaint & Redressal Cell', category: 'Cell', order: 103, description: 'Provides students with a transparent, fair, and efficient mechanism to address academic and campus concerns.' },
    { slug: 'higher-education-cell', name: 'Higher Education Cell', category: 'Cell', order: 104, description: 'Guides students toward postgraduate admissions, competitive exams (GATE, GRE, CAT), and global university pathways.' },
    { slug: 'ipr-cell', name: 'Intellectual Property Rights Cell (IPR Cell)', category: 'Cell', order: 105, description: 'Supports faculty and student innovators with patent drafting, copyright filing, trademark awareness, and IP commercialization.' },
    { slug: 'drug-free-campus-cell', name: 'Drug-Free Campus', category: 'Cell', order: 106, description: 'Promotes student health, awareness campaigns, and a strict drug-free, supportive campus environment.' },
    { slug: 'anti-ragging-cell', name: 'Anti-Ragging Cell', category: 'Cell', order: 107, description: 'Maintains a zero-tolerance anti-ragging policy with continuous campus vigilance, student orientation, and helpline support.' },
    { slug: 'women-grievance-redressal-cell', name: 'Women Grievance Redressal Cell', category: 'Cell', order: 108, description: 'Dedicated to safeguarding the rights, safety, gender equality, and overall well-being of women students and employees.' }
];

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
        { name: 'Dr. Subramanian', role: 'Librarian', image: '' },
        { name: 'Mr. Rajesh', role: 'Asst. Librarian', image: '' },
        { name: 'Ms. Priya', role: 'Library Assistant', image: '' }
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

const seedData = async () => {
    try {
        const seedIfEmpty = async (Model, data, query = {}, isCreate = false) => {
            const count = await Model.countDocuments(query);
            if (count === 0) {
                if (isCreate) await Model.create(data);
                else await Model.insertMany(data);
            }
        };

        const librarySeed = async () => {
            const libCount = await LibraryData.countDocuments();
            if (libCount === 0) {
                await LibraryData.create(DEFAULT_LIBRARY_DATA);
                console.log("Seeded Library Data");
            }
        };

        await Promise.all([
            seedIfEmpty(FacultyStat, facultyStatsData),
            seedIfEmpty(NewsEvent, newsEventsData),
            seedIfEmpty(HeroSlide, heroSlidesData),
            seedIfEmpty(GalleryImage, galleryImagesData),
            seedIfEmpty(PlacementPartner, placementPartnersData),
            seedIfEmpty(ManagementMember, managementTeamData),
            seedIfEmpty(Program, programsData),
            seedIfEmpty(MissionVision, missionVisionData, {}, true),
            seedIfEmpty(CoreBelief, coreBeliefsData),
            seedIfEmpty(UGCourse, ugCoursesData, { category: 'UG' }),
            seedIfEmpty(UGCourse, pgCoursesData, { category: 'PG' }),
            librarySeed(),
            seedIfEmpty(Department, departmentsData),
            seedIfEmpty(UGCourse, researchCoursesData, { category: 'Research' }),
            seedIfEmpty(ResearchItem, researchItemsData),
            seedIfEmpty(Career, careersData),
            seedIfEmpty(TickerAlert, tickerAlertsData),
            seedIfEmpty(Institution, institutionData, {}, true),
            seedIfEmpty(Infrastructure, infrastructureData, {}, true),
            seedIfEmpty(Sustainability, sustainabilityData, {}, true),
            seedIfEmpty(CommunityOutreach, communityOutreachData, {}, true),
            seedIfEmpty(Scholarship, scholarshipsData),
            seedIfEmpty(PlacementPage, placementPageData, {}, true),
            seedIfEmpty(Sport, sportsData),
            seedIfEmpty(SdgItem, sdgsData)
        ]);

        // Seeding Resources: Sync from data.js
        if (resourcesData && resourcesData.length > 0) {
            // Clear existing resources for these categories to prevent duplicates when titles change
            const categories = [...new Set(resourcesData.map(r => r.category))];
            await Resource.deleteMany({ category: { $in: categories } });

            // Insert fresh data
            await Resource.insertMany(resourcesData);
        }

        // Seeding Pages: Upsert to guarantee Gen Z content exists
        if (pagesData && pagesData.length > 0) {
            await Promise.all(pagesData.map(page =>
                PageContent.findOneAndUpdate(
                    { slug: page.slug },
                    page,
                    { upsert: true, new: true, setDefaultsOnInsert: true }
                )
            ));
        }

        await seedIfEmpty(ClubCell, DEFAULT_CLUBS_CELLS_SEED);

        // Ensure Science and Humanities exists in Department collection even when other departments were pre-seeded
        const shStatic = (departmentsData || []).find(d => d?.slug === 'science-and-humanities');
        if (shStatic) {
            const existingSh = await Department.findOne({
                $or: [
                    { slug: { $in: ['science-and-humanities', 'sh', 's&h', 'science-humanities'] } },
                    { name: /^science\s*(&|and)\s*humanit/i }
                ]
            }).lean();

            if (!existingSh) {
                const { id: _id, labs: _labs, faculty: _faculty, ...shPayload } = shStatic;
                await Department.create({
                    ...shPayload,
                    order: typeof shStatic.order === 'number' ? shStatic.order : 0,
                    hod: shStatic.hod ? {
                        name: shStatic.hod.name || '',
                        designation: shStatic.hod.designation || '',
                        image: shStatic.hod.image || '',
                        message: shStatic.hod.message || ''
                    } : undefined
                });
                clearCache('departments');
                console.log('Seeded missing Science and Humanities department');
            }
        }
    } catch (err) {
        console.error("Error seeding data:", err);
    }
};

const fixLegacyUrls = async () => {
    const updateUrl = async (Model, field) => {
        try {
            const docs = await Model.find({ [field]: /localhost/ });
            if (docs.length > 0) {
                for (const doc of docs) {
                    doc[field] = doc[field].replace(/http:\/\/localhost:\d+/, BASE_URL);
                    await doc.save();
                }
            }
        } catch (e) {
            console.error(`Error fixing URLs for ${Model.modelName}:`, e);
        }
    };

    await Promise.all([
        updateUrl(NewsEvent, 'image'),
        updateUrl(HeroSlide, 'image'),
        updateUrl(GalleryImage, 'src'),
        updateUrl(PlacementPartner, 'logo'),
        updateUrl(ManagementMember, 'image_url'),
        updateUrl(Program, 'image'),
        updateUrl(UGCourse, 'image'),
        updateUrl(Department, 'heroImage'),
        updateUrl(Department, 'hod.image'),
        updateUrl(ResearchItem, 'image'),
        updateUrl(Resource, 'fileUrl')
    ]);
};

const fixProgramLinks = async () => {
    try {
        for (const p of programsData) {
            if (p.link) {
                await Program.updateOne(
                    { title: p.title },
                    { $set: { link: p.link } }
                );
            }
        }
    } catch (err) {
        console.error("Error fixing program links:", err);
    }
};

// Routes
app.get('/api/faculty-stats', async (req, res) => {
    const cached = getCache('faculty-stats');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(facultyStatsData);
    try {
        const stats = await FacultyStat.find();
        const data = stats.length ? stats : facultyStatsData;
        setCache('faculty-stats', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching faculty-stats:", err);
        res.json(facultyStatsData);
    }

});

app.post('/api/faculty-stats', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new FacultyStat(req.body);
        await item.save();
        clearCache('faculty-stats');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/faculty-stats/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await FacultyStat.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('faculty-stats');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/faculty-stats/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await FacultyStat.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('faculty-stats');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/faculty-stats/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await FacultyStat.findByIdAndDelete(req.params.id);
        clearCache('faculty-stats');
        res.json({ message: "Deleted successfully" });

    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

app.get('/api/news-events', async (req, res) => {
    try {
        const { category, limit, sort } = req.query;
        const cacheKey = `news-events${category ? '-' + category : ''}`;

        // Check cache first
        const cached = getCache(cacheKey);
        if (cached) {
            console.log("Serving news/events from cache");
            return res.json(cached);
        }

        if (!isConnected) {
            console.log("Database not connected, returning fallback data");
            return res.json(newsEventsData);
        }

        // Build query
        const query = category ? { category } : {};
        let dbQuery = NewsEvent.find(query);

        // Apply sorting
        if (sort === 'oldest') {
            dbQuery = dbQuery.sort({ date: 1 });
        } else {
            dbQuery = dbQuery.sort({ date: -1 }); // Default: newest first
        }

        // Apply limit if specified
        if (limit) {
            const limitNum = parseInt(limit);
            if (limitNum > 0 && limitNum <= 100) {
                dbQuery = dbQuery.limit(limitNum);
            }
        }

        const events = await dbQuery;
        const data = events.length ? events : newsEventsData;

        // Cache the result
        setCache(cacheKey, data);

        res.json(data);
    } catch (err) {
        console.error("Error fetching news-events:", err);
        res.status(500).json({
            error: "Failed to fetch news/events",
            details: err.message
        });
    }
});

// Get single news/event by ID
app.get('/api/news-events/:id', async (req, res) => {
    try {
        const { id } = req.params;

        // Validate ID format
        if (!id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({ error: "Invalid ID format" });
        }

        if (!isConnected) {
            return res.status(503).json({ error: "Database not connected" });
        }

        const event = await NewsEvent.findById(id);

        if (!event) {
            return res.status(404).json({ error: "News/Event not found" });
        }

        res.json(event);
    } catch (err) {
        console.error("Error fetching single news/event:", err);
        res.status(500).json({
            error: "Failed to fetch news/event",
            details: err.message
        });
    }
});

app.post('/api/news-events', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    try {
        // Validate required fields
        const { title, image, date, category, desc } = req.body;

        if (!title) {
            return res.status(400).json({ error: "Title is required" });
        }

        if (!date) {
            return res.status(400).json({ error: "Date is required" });
        }

        const item = new NewsEvent({
            title: title.trim(),
            image: image || '',
            date: date ? String(date) : new Date().toISOString().split('T')[0],
            category: category || 'General',
            desc: desc || req.body.description || '',
            description: req.body.description || desc || '',
            content: req.body.content || desc || '',
            venue: req.body.venue || '',
            time: req.body.time || '',
            badge: req.body.badge || '',
            isFeatured: req.body.isFeatured || false,
            link: req.body.link || '',
            pdf_url: req.body.pdf_url || ''
        });

        const savedItem = await item.save();

        // Clear all related caches
        clearCache('news-events');
        clearCache('news-events' + 'all');
        if (category) clearCache('news-events' + category);

        console.log("News/Event created successfully:", savedItem._id);
        res.status(201).json({
            success: true,
            message: "News/Event created successfully",
            data: savedItem
        });
    } catch (err) {
        console.error("Error creating news/event:", err);
        res.status(500).json({ error: "Failed to create news/event", details: err.message });
    }
});

app.put('/api/news-events/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    try {
        const { id } = req.params;

        // Validate ID format
        if (!id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({ error: "Invalid ID format" });
        }

        // Check if item exists
        const existingItem = await NewsEvent.findById(id);
        if (!existingItem) {
            return res.status(404).json({ error: "News/Event not found" });
        }

        // Prepare update data
        const updateData = {
            title: req.body.title || existingItem.title,
            image: req.body.image !== undefined ? req.body.image : existingItem.image,
            date: req.body.date ? String(req.body.date) : existingItem.date,
            category: req.body.category || existingItem.category,
            desc: req.body.desc !== undefined ? req.body.desc : (req.body.description !== undefined ? req.body.description : existingItem.desc),
            description: req.body.description !== undefined ? req.body.description : existingItem.description,
            content: req.body.content !== undefined ? req.body.content : existingItem.content,
            venue: req.body.venue !== undefined ? req.body.venue : existingItem.venue,
            time: req.body.time !== undefined ? req.body.time : existingItem.time,
            badge: req.body.badge !== undefined ? req.body.badge : existingItem.badge,
            isFeatured: req.body.isFeatured !== undefined ? req.body.isFeatured : existingItem.isFeatured,
            link: req.body.link !== undefined ? req.body.link : existingItem.link,
            pdf_url: req.body.pdf_url !== undefined ? req.body.pdf_url : existingItem.pdf_url
        };

        // Trim string fields
        if (updateData.title) updateData.title = updateData.title.trim();
        if (updateData.desc) updateData.desc = updateData.desc.trim();

        const updatedItem = await NewsEvent.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });

        // Clear all related caches
        clearCache('news-events');
        clearCache('news-events' + 'all');
        clearCache('news-events' + (existingItem.category || ''));
        clearCache('news-events' + (req.body.category || ''));

        console.log("News/Event updated successfully:", id);
        res.json({
            success: true,
            message: "News/Event updated successfully",
            data: updatedItem
        });
    } catch (err) {
        console.error("Error updating news/event:", err);
        res.status(500).json({ error: "Failed to update news/event", details: err.message });
    }
});

app.patch('/api/news-events/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { id } = req.params;
        if (!id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({ error: "Invalid ID format" });
        }
        const updatedItem = await NewsEvent.findByIdAndUpdate(id, { $set: req.body }, { new: true });
        clearCache('news-events');
        res.json({ success: true, data: updatedItem });
    } catch (err) {
        res.status(500).json({ error: "Failed to update news/event" });
    }
});

app.delete('/api/news-events/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    try {
        const { id } = req.params;

        // Validate ID format
        if (!id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({ error: "Invalid ID format" });
        }

        // Check if item exists before deleting
        const existingItem = await NewsEvent.findById(id);
        if (!existingItem) {
            return res.status(404).json({ error: "News/Event not found" });
        }

        await NewsEvent.findByIdAndDelete(id);

        // Clear all related caches
        clearCache('news-events');
        clearCache('news-events' + 'all');
        clearCache('news-events' + (existingItem.category || ''));

        console.log("News/Event deleted successfully:", id);
        res.json({
            success: true,
            message: "News/Event deleted successfully",
            deletedId: id
        });
    } catch (err) {
        console.error("Error deleting news/event:", err);
        res.status(500).json({ error: "Failed to delete news/event", details: err.message });
    }
});

app.get('/api/hero-slides', async (req, res) => {
    const cached = getCache('hero-slides');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(heroSlidesData);
    try {
        const slides = await HeroSlide.find();
        const data = slides.length ? slides : heroSlidesData;
        setCache('hero-slides', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching hero-slides:", err);
        res.json(heroSlidesData);
    }

});

app.post('/api/hero-slides', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new HeroSlide(req.body);
        await item.save();
        clearCache('hero-slides');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/hero-slides/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await HeroSlide.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('hero-slides');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/hero-slides/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await HeroSlide.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('hero-slides');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/hero-slides/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await HeroSlide.findByIdAndDelete(req.params.id);
        clearCache('hero-slides');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

app.get('/api/gallery-images', async (req, res) => {
    const cached = getCache('gallery-images');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(galleryImagesData);
    try {
        const images = await GalleryImage.find();
        const data = images.length ? images : galleryImagesData;
        setCache('gallery-images', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching gallery-images:", err);
        res.json(galleryImagesData);
    }

});

const DEPARTMENT_ALIAS_GROUPS = [
    ['computer-science-and-engineering', 'cse', 'computer science and engineering'],
    ['electronics-and-communication-engineering', 'ece', 'electronics and communication engineering'],
    ['mechanical-engineering', 'mech', 'mechanical engineering'],
    ['electrical-and-electronics-engineering', 'eee', 'electrical and electronics engineering'],
    ['me-computer-science-and-engineering', 'me-cse', 'me computer science and engineering'],
    ['master-of-business-administration', 'mba', 'master of business administration'],
    ['artificial-intelligence-and-machine-learning', 'ai-ml', 'aiml', 'artificial intelligence and machine learning'],
    ['artificial-intelligence-and-data-science', 'ai-ds', 'aids', 'artificial intelligence and data science'],
    ['computer-science-and-engineering-cyber-security', 'cse-cyber-security', 'cyber-security', 'computer science and engineering cyber security'],
    ['biomedical-engineering', 'biomedical', 'bme', 'biomedical engineering'],
    ['information-technology', 'it', 'information technology'],
    ['agriculture-engineering', 'agri', 'agricultural-engineering', 'agriculture engineering'],
    ['construction-engineering-and-management', 'construction-mgmt', 'cem', 'construction engineering and management'],
    ['manufacturing-engineering', 'manufacturing', 'mfg', 'manufacturing engineering'],
    ['power-electronics-and-drives', 'ped', 'power electronics and drives'],
    ['structural-engineering', 'structural', 'structural engineering'],
    ['communication-systems', 'communication systems'],
    ['science-and-humanities', 'sh', 's&h', 'science-humanities', 'science and humanities', 'science & humanities']
];

const escapeRegex = (val) => String(val || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const canonicalizeDepartmentSlug = (slugOrName = '') => {
    const clean = String(slugOrName || '').trim().toLowerCase();
    if (!clean) return '';
    const group = DEPARTMENT_ALIAS_GROUPS.find(g => g.includes(clean));
    return group ? group[0] : clean;
};

const resolveDepartmentGalleryLookup = async (identifier) => {
    const raw = String(identifier || '').trim();
    const lower = raw.toLowerCase();
    const aliasSet = new Set();
    if (raw) aliasSet.add(raw);
    if (lower) aliasSet.add(lower);

    const group = DEPARTMENT_ALIAS_GROUPS.find(g => g.includes(lower));
    if (group) {
        group.forEach(item => aliasSet.add(item));
    }

    let deptDoc = null;
    if (isConnected && raw) {
        const candidates = Array.from(aliasSet).map(a => new RegExp(`^${escapeRegex(a)}$`, 'i'));
        const orQuery = [
            { slug: { $in: candidates } },
            { name: { $in: candidates } }
        ];
        if (mongoose.Types.ObjectId.isValid(raw)) {
            orQuery.unshift({ _id: raw });
        }
        deptDoc = await Department.findOne({ $or: orQuery });
        if (deptDoc) {
            if (deptDoc.slug) aliasSet.add(deptDoc.slug);
            if (deptDoc.name) aliasSet.add(deptDoc.name);
            const docCanonical = canonicalizeDepartmentSlug(deptDoc.slug || deptDoc.name);
            if (docCanonical) aliasSet.add(docCanonical);
            const docGroup = DEPARTMENT_ALIAS_GROUPS.find(g => g.includes((deptDoc.slug || '').toLowerCase()) || g.includes((deptDoc.name || '').toLowerCase()));
            if (docGroup) docGroup.forEach(item => aliasSet.add(item));
        }
    }

    const canonicalSlug = canonicalizeDepartmentSlug(deptDoc?.slug || raw);
    const regexes = Array.from(aliasSet)
        .filter(Boolean)
        .map(alias => new RegExp(`^${escapeRegex(alias)}$`, 'i'));

    return { canonicalSlug, deptDoc, regexes };
};

const clearGalleryCaches = () => {
    clearCache('gallery-images');
    clearCache('gallery-events');
    clearCache('departments');
};

app.post('/api/gallery-images', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const payload = { ...(req.body || {}) };
        if (payload.department) {
            payload.department = canonicalizeDepartmentSlug(payload.department);
        }
        const item = new GalleryImage(payload);
        await item.save();
        clearGalleryCaches();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/gallery-images/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const payload = { ...(req.body || {}) };
        if (payload.department) {
            payload.department = canonicalizeDepartmentSlug(payload.department);
        }
        const item = await GalleryImage.findByIdAndUpdate(req.params.id, payload, { new: true });
        clearGalleryCaches();
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/gallery-images/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const payload = { ...(req.body || {}) };
        if (payload.department) {
            payload.department = canonicalizeDepartmentSlug(payload.department);
        }
        const item = await GalleryImage.findByIdAndUpdate(req.params.id, { $set: payload }, { new: true });
        clearGalleryCaches();
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/gallery-images/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await GalleryImage.findByIdAndDelete(req.params.id);
        clearGalleryCaches();
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

// --- Gallery Events Routes ---
const normalizeGalleryEvent = (body) => {
    const data = { ...body };
    if (data.department) {
        data.department = canonicalizeDepartmentSlug(data.department);
    } else {
        data.department = '';
    }
    
    // Default eventName if empty
    if (!data.eventName || !data.eventName.toString().trim()) {
        data.eventName = data.title?.toString().trim() || (data.department ? `${data.department.toUpperCase()} Photo` : 'Gallery Photo');
    }

    // Fix date
    if (!data.date || data.date === '' || isNaN(new Date(data.date).getTime())) {
        data.date = new Date();
    } else {
        data.date = new Date(data.date);
    }

    // Parse photos if it's a JSON string, array, or single image
    let photosArr = [];
    if (typeof data.photos === 'string') {
        try {
            const parsed = JSON.parse(data.photos);
            if (Array.isArray(parsed)) photosArr = parsed;
            else if (typeof parsed === 'string' && parsed.trim()) photosArr = [{ src: parsed.trim() }];
        } catch (e) {
            if (data.photos.trim().startsWith('http') || data.photos.trim().startsWith('/') || data.photos.trim().startsWith('data:')) {
                photosArr = [{ src: data.photos.trim() }];
            }
        }
    } else if (Array.isArray(data.photos)) {
        photosArr = data.photos;
    }

    // If single image was sent via data.image or data.src or data.imageUrl or data.url
    const directUrl = data.image || data.src || data.imageUrl || data.url;
    if (directUrl && (!photosArr || photosArr.length === 0)) {
        photosArr = [{ src: directUrl, caption: data.caption || data.eventName || '' }];
    }

    // Normalize each photo item to { src, caption }
    data.photos = (Array.isArray(photosArr) ? photosArr : []).map(p => {
        if (typeof p === 'string') return { src: p, caption: '' };
        return {
            src: p.src || p.url || p.image || p.imageUrl || '',
            caption: p.caption || ''
        };
    }).filter(p => p.src && p.src.toString().trim() !== '');

    // If direct image exists and not yet in photos, ensure it's added
    if (directUrl && !data.photos.some(p => p.src === directUrl)) {
        data.photos.unshift({ src: directUrl, caption: data.caption || data.eventName || '' });
    }

    if (data.photos.length > 0 && !data.image) {
        data.image = data.photos[0].src;
    }

    return data;
};

app.get('/api/gallery-events', async (req, res) => {
    const cached = getCache('gallery-events');
    if (cached) return res.json(cached);

    try {
        const events = await GalleryEvent.find().sort({ date: -1 }).lean();
        setCache('gallery-events', events, 300);
        res.json(events);
    } catch (err) {
        console.error("Error fetching gallery-events:", err);
        res.status(500).json({ error: "Failed to fetch events" });
    }
});

app.post('/api/gallery-events', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const normalized = normalizeGalleryEvent(req.body);
        const item = new GalleryEvent(normalized);
        await item.save();
        clearGalleryCaches();
        res.status(201).json(item);
    } catch (err) {
        console.error("Error creating gallery event:", err);
        res.status(500).json({ error: "Failed to create event", details: err.message });
    }
});

app.put('/api/gallery-events/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const normalized = normalizeGalleryEvent(req.body);
        const item = await GalleryEvent.findByIdAndUpdate(req.params.id, normalized, { new: true });
        clearGalleryCaches();
        res.json(item);
    } catch (err) {
        console.error("Error updating gallery event:", err);
        res.status(500).json({ error: "Failed to update event", details: err.message });
    }
});

app.patch('/api/gallery-events/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const normalized = normalizeGalleryEvent(req.body);
        const item = await GalleryEvent.findByIdAndUpdate(req.params.id, { $set: normalized }, { new: true });
        clearGalleryCaches();
        res.json(item);
    } catch (err) {
        console.error("Error patching gallery event:", err);
        res.status(500).json({ error: "Failed to update event", details: err.message });
    }
});

app.delete('/api/gallery-events/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await GalleryEvent.findByIdAndDelete(req.params.id);
        clearGalleryCaches();
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete event" });
    }
});

// --- Fest Page Routes ---
app.get('/api/fest-page', async (req, res) => {
    const cached = getCache('fest-page');
    if (cached) return res.json(cached);

    try {
        let page = await FestPage.findOne().lean();
        if (!page) {
            const newPage = new FestPage({
                title: 'Sarvam',
                subtitle: 'Celebrating Talent & Culture',
                heroImage: ''
            });
            await newPage.save();
            page = newPage.toObject ? newPage.toObject() : newPage;
        } else if (typeof page.title === 'string' && /dhruva/i.test(page.title)) {
            page.title = page.title
                .replace(/DHRUVA\s*2026\s*&\s*SARVAM/gi, 'SARVAM 2026')
                .replace(/Dhruva\s*Fest/gi, 'Sarvam')
                .replace(/Dhruva/gi, 'Sarvam');
        }
        setCache('fest-page', page, 300);
        res.json(page);
    } catch (err) {
        console.error("Error fetching fest-page:", err);
        res.status(500).json({ error: "Failed to fetch fest page" });
    }
});

app.put('/api/fest-page', async (req, res) => {
    try {
        const updated = await FestPage.findOneAndUpdate({}, req.body, { new: true, upsert: true });
        clearCache('fest-page');
        res.json(updated);
    } catch (err) {
        console.error("Error updating fest-page:", err);
        res.status(500).json({ error: "Update failed" });
    }
});

app.patch('/api/fest-page', async (req, res) => {
    try {
        const updated = await FestPage.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        clearCache('fest-page');
        res.json(updated);
    } catch (err) {
        console.error("Error patching fest-page:", err);
        res.status(500).json({ error: "Patch failed" });
    }
});

app.get('/api/placement-partners', async (req, res) => {
    const { split } = req.query;
    const cacheKey = `placement-partners${split === 'true' ? '-split' : ''}`;

    const cached = getCache(cacheKey);
    if (cached) return res.json(cached);

    if (!isConnected) {
        if (split === 'true') {
            return res.json({
                row1: placementPartnersData.filter(p => p.row === 1),
                row2: placementPartnersData.filter(p => p.row === 2)
            });
        }
        return res.json(placementPartnersData);
    }

    try {
        const partners = await PlacementPartner.find().sort({ name: 1 });
        const partnersToReturn = partners.length ? partners : placementPartnersData;

        let responseData;
        if (split === 'true') {
            responseData = {
                row1: partnersToReturn.filter(p => p.row === 1 || !p.row),
                row2: partnersToReturn.filter(p => p.row === 2)
            };
        } else {
            responseData = partnersToReturn;
        }

        setCache(cacheKey, responseData);
        res.json(responseData);
    } catch (err) {
        console.error("Error fetching placement-partners:", err);
        if (split === 'true') {
            return res.json({
                row1: placementPartnersData.filter(p => p.row === 1 || !p.row),
                row2: placementPartnersData.filter(p => p.row === 2)
            });
        }
        res.json(placementPartnersData);
    }
});

app.post('/api/placement-partners', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new PlacementPartner(req.body);
        await item.save();
        clearCache('placement-partners');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/placement-partners/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PlacementPartner.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('placement-partners');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/placement-partners/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PlacementPartner.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('placement-partners');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/placement-partners/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PlacementPartner.findByIdAndDelete(req.params.id);
        clearCache('placement-partners');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

app.get('/api/management-team', async (req, res) => {
    const cached = getCache('management-team' + (req.query.category || ''));
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(managementTeamData);
    try {
        const { category } = req.query;
        const query = category ? { category } : {};
        const team = await ManagementMember.find(query).sort({ order: 1 });
        const data = team.length ? team : managementTeamData;
        setCache('management-team' + (req.query.category || ''), data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching management-team:", err);
        res.json(managementTeamData);
    }
});

// Management Team CRUD
app.post('/api/management-team', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new ManagementMember(req.body);
        await item.save();
        clearCache('management-team');
        if (item.category) clearCache('management-team' + item.category);
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/management-team/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await ManagementMember.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('management-team');
        if (item && item.category) clearCache('management-team' + item.category);
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/management-team/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await ManagementMember.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('management-team');
        if (item && item.category) clearCache('management-team' + item.category);
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/management-team/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await ManagementMember.findById(req.params.id);
        await ManagementMember.findByIdAndDelete(req.params.id);
        clearCache('management-team');
        if (item && item.category) clearCache('management-team' + item.category);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});



app.get('/api/programs', async (req, res) => {
    const cached = getCache('programs');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(programsData);
    try {
        const programs = await Program.find();
        const data = programs.length ? programs : programsData;
        setCache('programs', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching programs:", err);
        res.json(programsData);
    }

});

app.post('/api/programs', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Program(req.body);
        await item.save();
        clearCache('programs');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/programs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Program.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('programs');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/programs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Program.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('programs');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/programs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Program.findByIdAndDelete(req.params.id);
        clearCache('programs');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

app.get('/api/life-at-EASA', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const { category } = req.query;
        const query = category ? { category } : {};
        const items = await LifeOfEASA.find(query).sort({ date: -1 });
        res.json(items);
    } catch (err) {
        console.error("Error fetching LifeOfEASA:", err);
        res.status(500).json({ error: "Failed to fetch items" });
    }
});

app.post('/api/life-at-EASA', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const newItem = new LifeOfEASA(req.body);
        await newItem.save();
        res.status(201).json(newItem);
    } catch (err) {
        console.error("Error creating LifeOfEASA item:", err);
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/life-at-EASA/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updatedItem = await LifeOfEASA.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!updatedItem) return res.status(404).json({ error: "Item not found" });
        res.json(updatedItem);
    } catch (err) {
        console.error("Error updating LifeOfEASA item:", err);
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/life-at-EASA/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updatedItem = await LifeOfEASA.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        if (!updatedItem) return res.status(404).json({ error: "Item not found" });
        res.json(updatedItem);
    } catch (err) {
        console.error("Error patching LifeOfEASA item:", err);
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/life-at-EASA/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const deletedItem = await LifeOfEASA.findByIdAndDelete(req.params.id);
        if (!deletedItem) return res.status(404).json({ error: "Item not found" });
        res.json({ message: "Item deleted successfully" });
    } catch (err) {
        console.error("Error deleting LifeOfEASA item:", err);
        res.status(500).json({ error: "Failed to delete item" });
    }
});

app.post(['/api/admissions', '/api/admissions/register'], async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const newAdmission = new Admission(req.body);
        await newAdmission.save();

        // --- Send Email Notifications ---
        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New Admission Form Submission - ${req.body.name}`,
                html: `
                    <h2>New Admission Application Received</h2>
                    <p><strong>Name:</strong> ${req.body.name}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Phone:</strong> ${req.body.phone}</p>
                    <p><strong>Course:</strong> ${req.body.course}</p>
                    <p><strong>District:</strong> ${req.body.district}, ${req.body.state}</p>
                    <hr />
                    <p>This is an automated notification from the EASA College website.</p>
                `
            };

            const userMail = {
                to: req.body.email,
                subject: `Acknowledgment: Admission Application Received - EASA College`,
                html: `
                    <div style="font-family: sans-serif; line-height: 1.6; color: #333;">
                        <h2 style="color: #1a73e8;">Dear ${req.body.name},</h2>
                        <p>Thank you for showing interest in <strong>EASA College of Engineering and Technology</strong>.</p>
                        <p>We have successfully received your admission application for the <strong>${req.body.course}</strong> course. Our admissions team will review your details and contact you shortly.</p>
                        <p><strong>Summary of your application:</strong></p>
                        <ul>
                            <li><strong>Course:</strong> ${req.body.course}</li>
                            <li><strong>District:</strong> ${req.body.district}</li>
                        </ul>
                        <p>If you have any urgent queries, feel free to contact us at +91 73737 32569.</p>
                        <p>Best regards,<br/><strong>Admissions Team<br/>EASA College</strong></p>
                    </div>
                `
            };

            await Promise.all([
                sendEmail(adminMail),
                sendEmail(userMail)
            ]);
            console.log("Admission notification emails sent successfully");
        } catch (mailErr) {
            console.error("Failed to send admission email notifications:", mailErr.message);
        }

        res.status(201).json({ message: "Admission application submitted successfully" });
    } catch (err) {
        console.error("Error submitting admission:", err);
        res.status(500).json({ error: "Failed to submit application" });
    }
});

app.get('/api/admissions', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const admissions = await Admission.find().sort({ createdAt: -1 });
        res.json(admissions);
    } catch (err) {
        console.error("Error fetching admissions:", err);
        res.status(500).json({ error: "Failed to fetch admissions" });
    }
});

app.delete('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { id } = req.params;
        const result = await Admission.findByIdAndDelete(id);
        if (!result) return res.status(404).json({ error: "Admission not found" });
        res.json({ message: "Admission deleted successfully" });
    } catch (err) {
        console.error("Error deleting admission:", err);
        res.status(500).json({ error: "Failed to delete admission" });
    }
});

app.put('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { id } = req.params;
        const result = await Admission.findByIdAndUpdate(id, req.body, { new: true });
        if (!result) return res.status(404).json({ error: "Admission not found" });
        res.json(result);
    } catch (err) {
        console.error("Error updating admission:", err);
        res.status(500).json({ error: "Failed to update admission" });
    }
});

app.patch('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { id } = req.params;
        const result = await Admission.findByIdAndUpdate(id, { $set: req.body }, { new: true });
        if (!result) return res.status(404).json({ error: "Admission not found" });
        res.json(result);
    } catch (err) {
        console.error("Error patching admission:", err);
        res.status(500).json({ error: "Failed to update admission" });
    }
});

const OUTCOME_FIELDS = new Set(['po', 'peo', 'pso', 'wk']);

const normalizeOutcomeType = (type) => {
    const normalizedType = String(type || '').toLowerCase();
    return OUTCOME_FIELDS.has(normalizedType) ? normalizedType : null;
};

const getOutcomeText = (body) => {
    const value = body?.text ?? body?.point ?? body?.value ?? '';
    return String(value).trim();
};

const getOutcomePoints = (department, type) => {
    return Array.isArray(department[type]) ? [...department[type]] : [];
};

const findDepartmentByIdentifier = async (identifier) => {
    if (mongoose.Types.ObjectId.isValid(identifier)) {
        return Department.findOne({ $or: [{ _id: identifier }, { slug: identifier }] });
    }
    return Department.findOne({ slug: identifier });
};

const updateDepartmentOutcomePoint = async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    const type = normalizeOutcomeType(req.params.type);
    if (!type) {
        return res.status(400).json({ error: "Invalid outcome type. Use po, peo, pso, or wk." });
    }

    const pointText = getOutcomeText(req.body);
    if (!pointText) {
        return res.status(400).json({ error: "Point text is required" });
    }

    const pointIndex = Number.parseInt(req.params.index, 10);
    if (!Number.isInteger(pointIndex) || pointIndex < 0) {
        return res.status(400).json({ error: "Invalid point index" });
    }

    try {
        const department = await findDepartmentByIdentifier(req.params.identifier);
        if (!department) return res.status(404).json({ error: "Department not found" });

        const points = getOutcomePoints(department, type);
        if (pointIndex >= points.length) {
            return res.status(404).json({ error: "Point not found" });
        }

        points[pointIndex] = pointText;
        department[type] = points;
        await department.save();
        clearCache('departments');

        res.json(department);
    } catch (err) {
        console.error("Error updating department outcome point:", err);
        res.status(500).json({ error: "Failed to update point" });
    }
};

// Department Routes
app.get('/api/departments', async (req, res) => {
    const cached = getCache('departments');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json([]); // Return empty if DB not connected
    try {
        const depts = await Department.find().sort({ order: 1 }).lean();
        // REMOVED FALLBACK: const data = depts.length ? depts : departmentsData;
        const data = depts;
        setCache('departments', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching departments:", err);
        res.status(500).json({ error: "Failed to fetch departments" });
    }
});

app.get('/api/departments/:identifier/outcomes', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const department = await findDepartmentByIdentifier(req.params.identifier);
        if (!department) return res.status(404).json({ error: "Department not found" });

        res.json({
            departmentId: department._id,
            slug: department.slug,
            name: department.name,
            po: getOutcomePoints(department, 'po'),
            peo: getOutcomePoints(department, 'peo'),
            pso: getOutcomePoints(department, 'pso'),
            wk: getOutcomePoints(department, 'wk')
        });
    } catch (err) {
        console.error("Error fetching department outcomes:", err);
        res.status(500).json({ error: "Failed to fetch outcomes" });
    }
});

app.get('/api/departments/:identifier/outcomes/:type', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    const type = normalizeOutcomeType(req.params.type);
    if (!type) {
        return res.status(400).json({ error: "Invalid outcome type. Use po, peo, pso, or wk." });
    }

    try {
        const department = await findDepartmentByIdentifier(req.params.identifier);
        if (!department) return res.status(404).json({ error: "Department not found" });

        res.json({
            departmentId: department._id,
            slug: department.slug,
            name: department.name,
            type,
            points: getOutcomePoints(department, type)
        });
    } catch (err) {
        console.error("Error fetching department outcome points:", err);
        res.status(500).json({ error: "Failed to fetch points" });
    }
});

app.post('/api/departments/:identifier/outcomes/:type', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    const type = normalizeOutcomeType(req.params.type);
    if (!type) {
        return res.status(400).json({ error: "Invalid outcome type. Use po, peo, pso, or wk." });
    }

    const pointText = getOutcomeText(req.body);
    if (!pointText) {
        return res.status(400).json({ error: "Point text is required" });
    }

    try {
        const department = await findDepartmentByIdentifier(req.params.identifier);
        if (!department) return res.status(404).json({ error: "Department not found" });

        const points = getOutcomePoints(department, type);
        const insertAt = Number.parseInt(req.body?.position, 10);
        if (Number.isInteger(insertAt) && insertAt >= 0 && insertAt <= points.length) {
            points.splice(insertAt, 0, pointText);
        } else {
            points.push(pointText);
        }

        department[type] = points;
        await department.save();
        clearCache('departments');

        res.status(201).json(department);
    } catch (err) {
        console.error("Error adding department outcome point:", err);
        res.status(500).json({ error: "Failed to add point" });
    }
});

app.put('/api/departments/:identifier/outcomes/:type/:index', updateDepartmentOutcomePoint);
app.patch('/api/departments/:identifier/outcomes/:type/:index', updateDepartmentOutcomePoint);

app.delete('/api/departments/:identifier/outcomes/:type/:index', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });

    const type = normalizeOutcomeType(req.params.type);
    if (!type) {
        return res.status(400).json({ error: "Invalid outcome type. Use po, peo, pso, or wk." });
    }

    const pointIndex = Number.parseInt(req.params.index, 10);
    if (!Number.isInteger(pointIndex) || pointIndex < 0) {
        return res.status(400).json({ error: "Invalid point index" });
    }

    try {
        const department = await findDepartmentByIdentifier(req.params.identifier);
        if (!department) return res.status(404).json({ error: "Department not found" });

        const points = getOutcomePoints(department, type);
        if (pointIndex >= points.length) {
            return res.status(404).json({ error: "Point not found" });
        }

        points.splice(pointIndex, 1);
        department[type] = points;
        await department.save();
        clearCache('departments');

        res.json(department);
    } catch (err) {
        console.error("Error deleting department outcome point:", err);
        res.status(500).json({ error: "Failed to delete point" });
    }
});

app.get('/api/departments/:slug', async (req, res) => {
    if (!isConnected) {
        const dept = departmentsData.find(d => d.slug === req.params.slug);
        return res.json(dept);
    }
    try {
        const dept = await Department.findOne({ slug: req.params.slug });
        res.json(dept);
    } catch (err) {
        console.error("Error fetching department:", err);
        res.status(500).json({ error: "Failed to fetch department" });
    }
});

app.post('/api/departments', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { _id, __v, ...createData } = req.body || {};
        if (Array.isArray(createData.mou) && createData.mou.length > 0 && createData.mouCustomized === undefined) {
            createData.mouCustomized = true;
        }
        const item = new Department(createData);
        await item.save();
        clearCache('departments'); // Invalidate cache
        res.status(201).json(item);
    } catch (err) {
        console.error("Error creating department:", err);
        res.status(500).json({ error: "Failed to create department: " + err.message });
    }
});

app.put('/api/departments/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { _id, __v, ...updateData } = req.body || {};
        if (Array.isArray(updateData.mou)) {
            updateData.mouCustomized = true;
        }
        const item = await Department.findByIdAndUpdate(req.params.id, updateData, { new: true });
        if (!item) return res.status(404).json({ error: "Department not found" });
        clearCache('departments'); // Invalidate cache
        res.json(item);
    } catch (err) {
        console.error("Error updating department:", err);
        res.status(500).json({ error: "Failed to update department: " + err.message });
    }
});

app.patch('/api/departments/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { _id, __v, ...updateData } = req.body || {};
        if (Array.isArray(updateData.mou)) {
            updateData.mouCustomized = true;
        }
        const item = await Department.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true });
        if (!item) return res.status(404).json({ error: "Department not found" });
        clearCache('departments'); // Invalidate cache
        res.json(item);
    } catch (err) {
        console.error("Error updating department:", err);
        res.status(500).json({ error: "Failed to update department: " + err.message });
    }
});

app.delete('/api/departments/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Department.findByIdAndDelete(req.params.id);
        clearCache('departments'); // Invalidate cache
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete department" });
    }
});

// ==================== FACULTY ROUTES ====================
app.get('/api/faculty', async (req, res) => {
    const { department } = req.query;
    const normalizedDeptKey = department ? (canonicalizeDepartmentSlug(department) || String(department).trim().toLowerCase()) : 'all';
    const cacheKey = `faculty_${normalizedDeptKey}`;
    const cached = getCache(cacheKey);
    if (cached) return res.json(cached);

    if (!isConnected) return res.json([]);
    try {
        let query = {};
        if (department) {
            const { regexes } = await resolveDepartmentGalleryLookup(department);
            query = regexes.length > 0 ? { department: { $in: regexes } } : { department };
        }
        const faculty = await Faculty.find(query).sort({ order: 1 }).lean();
        setCache(cacheKey, faculty, 300);
        res.json(faculty);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch faculty" });
    }
});

const normalizeFacultyPayload = (body = {}) => {
    const { _id, __v, ...rest } = body || {};
    const innerDept = rest.researchArea ?? rest.subject;
    return {
        ...rest,
        ...(innerDept !== undefined ? { researchArea: String(innerDept).trim() } : {})
    };
};

app.post('/api/faculty', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Faculty(normalizeFacultyPayload(req.body));
        await item.save();
        clearCache('faculty_');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create faculty" });
    }
});

app.put('/api/faculty/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Faculty.findByIdAndUpdate(req.params.id, normalizeFacultyPayload(req.body), { new: true });
        clearCache('faculty_');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update faculty" });
    }
});

app.patch('/api/faculty/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Faculty.findByIdAndUpdate(req.params.id, { $set: normalizeFacultyPayload(req.body) }, { new: true });
        clearCache('faculty_');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update faculty" });
    }
});

app.delete('/api/faculty/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Faculty.findByIdAndDelete(req.params.id);
        clearCache('faculty_');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete faculty" });
    }
});

// ==================== DEPARTMENT SPECIFIC ROUTES ====================

const runOptionalMultiUpload = (req, res, next) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
        return next();
    }
    const middleware = isAwsStorageConfigured() ? uploadS3.any() : upload.any();
    middleware(req, res, (err) => {
        if (err) {
            console.error('Department gallery upload error:', err);
            return res.status(500).json({ error: 'Upload Failed', details: err.message });
        }
        next();
    });
};

app.get('/api/departments/:slug/gallery', async (req, res) => {
    try {
        if (!isConnected) {
            return res.json({ events: [], images: [], departmentGallery: [] });
        }
        const { canonicalSlug, deptDoc, regexes } = await resolveDepartmentGalleryLookup(req.params.slug);
        if (regexes.length === 0) {
            return res.json({ events: [], images: [], departmentGallery: [], departmentSlug: canonicalSlug });
        }
        const [events, images] = await Promise.all([
            GalleryEvent.find({ department: { $in: regexes } }).sort({ date: -1, _id: -1 }).lean(),
            GalleryImage.find({ department: { $in: regexes } }).sort({ _id: -1 }).lean()
        ]);
        const departmentGallery = Array.isArray(deptDoc?.gallery) ? deptDoc.gallery : [];

        res.json({ events, images, departmentGallery, departmentSlug: canonicalSlug });
    } catch (err) {
        console.error('Error fetching department gallery:', err);
        res.json({ events: [], images: [], departmentGallery: [] });
    }
});

app.post('/api/departments/:slug/gallery', runOptionalMultiUpload, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { canonicalSlug } = await resolveDepartmentGalleryLookup(req.params.slug);
        if (!canonicalSlug) {
            return res.status(400).json({ error: "Department slug is required" });
        }

        const body = req.body || {};
        const uploadedPhotos = Array.isArray(req.files)
            ? req.files
                .map(file => getUploadedFileUrl(req, file))
                .filter(Boolean)
                .map(src => ({ src, caption: body.caption || body.eventName || body.title || '' }))
            : [];

        const normalized = normalizeGalleryEvent({
            ...body,
            department: canonicalSlug,
            photos: uploadedPhotos.length > 0 ? uploadedPhotos : body.photos
        });

        if (uploadedPhotos.length > 0 && Array.isArray(body.photos)) {
            const extra = normalizeGalleryEvent({ ...body, department: canonicalSlug }).photos;
            extra.forEach(p => {
                if (!normalized.photos.some(ep => ep.src === p.src)) normalized.photos.push(p);
            });
        }

        if (!normalized.photos || normalized.photos.length === 0) {
            return res.status(400).json({ error: "Please upload at least one photo or provide a valid image URL" });
        }

        const item = new GalleryEvent(normalized);
        await item.save();
        clearGalleryCaches();
        res.status(201).json(item);
    } catch (err) {
        console.error("Error adding department gallery photo:", err);
        res.status(500).json({ error: "Failed to save department gallery photo", details: err.message });
    }
});

app.put('/api/departments/:slug/gallery/:photoId', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { canonicalSlug, deptDoc } = await resolveDepartmentGalleryLookup(req.params.slug);
        const { photoId } = req.params;
        const body = req.body || {};

        if (mongoose.Types.ObjectId.isValid(photoId)) {
            const existingEvent = await GalleryEvent.findById(photoId);
            if (existingEvent) {
                const normalized = normalizeGalleryEvent({ ...body, department: canonicalSlug });
                const updated = await GalleryEvent.findByIdAndUpdate(photoId, normalized, { new: true });
                clearGalleryCaches();
                return res.json(updated);
            }

            const existingImage = await GalleryImage.findById(photoId);
            if (existingImage) {
                const updated = await GalleryImage.findByIdAndUpdate(photoId, {
                    ...body,
                    src: body.src || body.image || body.url || existingImage.src,
                    caption: body.caption ?? body.eventName ?? body.title ?? existingImage.caption,
                    department: canonicalSlug
                }, { new: true });
                clearGalleryCaches();
                return res.json(updated);
            }
        }

        if (deptDoc && Array.isArray(deptDoc.gallery)) {
            const idx = deptDoc.gallery.findIndex((g, i) => String(g?._id || i) === String(photoId));
            if (idx !== -1) {
                deptDoc.gallery[idx] = {
                    ...(deptDoc.gallery[idx].toObject ? deptDoc.gallery[idx].toObject() : deptDoc.gallery[idx]),
                    src: body.src || body.image || body.url || deptDoc.gallery[idx].src,
                    caption: body.caption ?? body.title ?? body.eventName ?? deptDoc.gallery[idx].caption,
                    title: body.title ?? body.eventName ?? deptDoc.gallery[idx].title,
                    date: body.date ?? deptDoc.gallery[idx].date
                };
                await deptDoc.save();
                clearGalleryCaches();
                return res.json(deptDoc.gallery[idx]);
            }
        }

        return res.status(404).json({ error: "Gallery photo not found" });
    } catch (err) {
        console.error("Error updating department gallery photo:", err);
        res.status(500).json({ error: "Failed to update gallery photo", details: err.message });
    }
});

app.delete('/api/departments/:slug/gallery/:photoId', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { deptDoc } = await resolveDepartmentGalleryLookup(req.params.slug);
        const { photoId } = req.params;

        if (mongoose.Types.ObjectId.isValid(photoId)) {
            const deletedEvent = await GalleryEvent.findByIdAndDelete(photoId);
            if (deletedEvent) {
                clearGalleryCaches();
                return res.json({ message: "Deleted successfully" });
            }
            const deletedImage = await GalleryImage.findByIdAndDelete(photoId);
            if (deletedImage) {
                clearGalleryCaches();
                return res.json({ message: "Deleted successfully" });
            }
        }

        if (deptDoc && Array.isArray(deptDoc.gallery)) {
            const beforeLen = deptDoc.gallery.length;
            deptDoc.gallery = deptDoc.gallery.filter((g, i) => String(g?._id || i) !== String(photoId));
            if (deptDoc.gallery.length !== beforeLen) {
                await deptDoc.save();
                clearGalleryCaches();
                return res.json({ message: "Deleted successfully" });
            }
        }

        return res.status(404).json({ error: "Gallery photo not found" });
    } catch (err) {
        console.error("Error deleting department gallery photo:", err);
        res.status(500).json({ error: "Failed to delete gallery photo" });
    }
});

// ==================== DEPARTMENT INDUSTRY COLLABORATIONS (MOU) ====================
const normalizeMouItem = (body = {}) => ({
    partner: String(body.partner || body.organization || body.company || '').trim(),
    purpose: String(body.purpose || body.description || '').trim(),
    year: String(body.year || body.date || '').trim(),
    benefits: String(body.benefits || body.focus || '').trim(),
    logo: String(body.logo || body.image || '').trim(),
    documentUrl: String(body.documentUrl || body.pdf_url || body.fileUrl || '').trim()
});

const findStaticDepartmentEntry = (slugOrName = '') => {
    const clean = String(slugOrName || '').trim().toLowerCase();
    const canonical = canonicalizeDepartmentSlug(clean);
    return (departmentsData || []).find(d => {
        const dSlug = String(d?.slug || d?.id || '').trim().toLowerCase();
        const dName = String(d?.name || '').trim().toLowerCase();
        return (
            dSlug === clean ||
            dName === clean ||
            (canonical && (canonicalizeDepartmentSlug(dSlug) === canonical || canonicalizeDepartmentSlug(dName) === canonical))
        );
    }) || null;
};

const ensureDepartmentMouSeeded = (deptDoc, staticDept) => {
    if (!deptDoc) return;
    if (!deptDoc.mouCustomized && (!Array.isArray(deptDoc.mou) || deptDoc.mou.length === 0) && Array.isArray(staticDept?.mou) && staticDept.mou.length > 0) {
        deptDoc.mou = staticDept.mou.map(m => normalizeMouItem(m));
    }
};

const findMouSubdocIndex = (mouList, mouId) => {
    if (!Array.isArray(mouList)) return -1;
    const rawId = String(mouId || '').trim();
    const byId = mouList.findIndex(m => m && m._id && String(m._id) === rawId);
    if (byId >= 0) return byId;
    const staticMatch = /^static-(\d+)$/i.exec(rawId);
    if (staticMatch) {
        const idx = Number(staticMatch[1]);
        return (idx >= 0 && idx < mouList.length) ? idx : -1;
    }
    if (/^\d+$/.test(rawId)) {
        const idx = Number(rawId);
        return (idx >= 0 && idx < mouList.length) ? idx : -1;
    }
    return -1;
};

const resolveOrCreateDepartmentForMou = async (identifier) => {
    const { canonicalSlug, deptDoc: existingDoc } = await resolveDepartmentGalleryLookup(identifier);
    const staticDept = findStaticDepartmentEntry(canonicalSlug || identifier);
    let deptDoc = existingDoc;
    if (!deptDoc && canonicalSlug) {
        deptDoc = new Department({
            slug: staticDept?.slug || canonicalSlug,
            name: staticDept?.name || canonicalSlug.replace(/-/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase()),
            type: staticDept?.type || 'UG',
            heroImage: staticDept?.heroImage || '',
            overview: staticDept?.overview || '',
            mouCustomized: false,
            mou: []
        });
    }
    return { canonicalSlug, deptDoc, staticDept };
};

app.get('/api/departments/:slug/mou', async (req, res) => {
    try {
        const { canonicalSlug, deptDoc } = await resolveDepartmentGalleryLookup(req.params.slug);
        const staticDept = findStaticDepartmentEntry(canonicalSlug || req.params.slug);

        if (deptDoc && (deptDoc.mouCustomized || (Array.isArray(deptDoc.mou) && deptDoc.mou.length > 0))) {
            return res.json({
                items: Array.isArray(deptDoc.mou) ? deptDoc.mou : [],
                isStaticFallback: false,
                mouCustomized: Boolean(deptDoc.mouCustomized),
                departmentSlug: canonicalSlug
            });
        }

        const staticMous = Array.isArray(staticDept?.mou)
            ? staticDept.mou.map((m, idx) => ({ ...normalizeMouItem(m), _id: `static-${idx}`, isStatic: true }))
            : [];

        res.json({
            items: staticMous,
            isStaticFallback: staticMous.length > 0,
            mouCustomized: false,
            departmentSlug: canonicalSlug
        });
    } catch (err) {
        console.error('Error fetching department MOUs:', err);
        res.json({ items: [], isStaticFallback: false, mouCustomized: false });
    }
});

app.post('/api/departments/:slug/mou', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const normalized = normalizeMouItem(req.body);
        if (!normalized.partner || !normalized.purpose) {
            return res.status(400).json({ error: "Partner organization name and collaboration purpose are required" });
        }

        const { canonicalSlug, deptDoc, staticDept } = await resolveOrCreateDepartmentForMou(req.params.slug);
        if (!deptDoc) {
            return res.status(400).json({ error: "Valid department slug is required" });
        }

        ensureDepartmentMouSeeded(deptDoc, staticDept);
        if (!Array.isArray(deptDoc.mou)) deptDoc.mou = [];
        deptDoc.mou.push(normalized);
        deptDoc.mouCustomized = true;
        await deptDoc.save();
        clearCache('departments');

        const createdItem = deptDoc.mou[deptDoc.mou.length - 1];
        res.status(201).json({
            item: createdItem,
            items: deptDoc.mou,
            departmentSlug: canonicalSlug
        });
    } catch (err) {
        console.error("Error adding department MOU:", err);
        res.status(500).json({ error: "Failed to save industry collaboration", details: err.message });
    }
});

app.put('/api/departments/:slug/mou/:mouId', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const normalized = normalizeMouItem(req.body);
        if (!normalized.partner || !normalized.purpose) {
            return res.status(400).json({ error: "Partner organization name and collaboration purpose are required" });
        }

        const { canonicalSlug, deptDoc, staticDept } = await resolveOrCreateDepartmentForMou(req.params.slug);
        if (!deptDoc) {
            return res.status(404).json({ error: "Department not found" });
        }

        ensureDepartmentMouSeeded(deptDoc, staticDept);
        const idx = findMouSubdocIndex(deptDoc.mou, req.params.mouId);
        if (idx < 0) {
            return res.status(404).json({ error: "Industry collaboration not found" });
        }

        const existingId = deptDoc.mou[idx]?._id;
        deptDoc.mou[idx] = existingId ? { _id: existingId, ...normalized } : normalized;
        deptDoc.mouCustomized = true;
        await deptDoc.save();
        clearCache('departments');

        res.json({
            item: deptDoc.mou[idx],
            items: deptDoc.mou,
            departmentSlug: canonicalSlug
        });
    } catch (err) {
        console.error("Error updating department MOU:", err);
        res.status(500).json({ error: "Failed to update industry collaboration", details: err.message });
    }
});

app.delete('/api/departments/:slug/mou/:mouId', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { canonicalSlug, deptDoc, staticDept } = await resolveOrCreateDepartmentForMou(req.params.slug);
        if (!deptDoc) {
            return res.status(404).json({ error: "Department not found" });
        }

        ensureDepartmentMouSeeded(deptDoc, staticDept);
        const idx = findMouSubdocIndex(deptDoc.mou, req.params.mouId);
        if (idx < 0) {
            return res.status(404).json({ error: "Industry collaboration not found" });
        }

        deptDoc.mou.splice(idx, 1);
        deptDoc.mouCustomized = true;
        await deptDoc.save();
        clearCache('departments');

        res.json({
            message: "Deleted successfully",
            items: deptDoc.mou,
            departmentSlug: canonicalSlug
        });
    } catch (err) {
        console.error("Error deleting department MOU:", err);
        res.status(500).json({ error: "Failed to delete industry collaboration" });
    }
});

app.get('/api/departments/:slug/events', async (req, res) => {
    try {
        if (!isConnected) return res.json([]);
        const { regexes } = await resolveDepartmentGalleryLookup(req.params.slug);
        if (regexes.length === 0) return res.json([]);
        const events = await NewsEvent.find({ category: { $in: regexes } }).sort({ date: -1, _id: -1 }).lean();
        res.json(events);
    } catch (err) {
        console.error('Error fetching department events:', err);
        res.json([]);
    }
});

// ==================== DEPARTMENT LABORATORIES ====================
app.get('/api/departments/:slug/labs', async (req, res) => {
    try {
        if (!isConnected) return res.json([]);
        const { regexes } = await resolveDepartmentGalleryLookup(req.params.slug);
        if (regexes.length === 0) return res.json([]);
        const labs = await DepartmentLab.find({ department: { $in: regexes } }).sort({ order: 1, _id: 1 }).lean();
        res.json(labs);
    } catch (err) {
        console.error('Error fetching department labs:', err);
        res.json([]);
    }
});

app.get('/api/department-labs', async (req, res) => {
    try {
        if (!isConnected) return res.json([]);
        const { department } = req.query;
        let query = {};
        if (department) {
            const { regexes } = await resolveDepartmentGalleryLookup(department);
            query = regexes.length > 0 ? { department: { $in: regexes } } : { department };
        }
        const labs = await DepartmentLab.find(query).sort({ order: 1, _id: 1 }).lean();
        res.json(labs);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch department labs" });
    }
});

app.post('/api/department-labs', async (req, res) => {
    try {
        const lab = new DepartmentLab(req.body);
        await lab.save();
        res.json(lab);
    } catch (err) {
        console.error("Error creating department lab:", err);
        res.status(500).json({ error: "Failed to create department lab: " + err.message });
    }
});

app.put('/api/department-labs/:id', async (req, res) => {
    try {
        const lab = await DepartmentLab.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(lab);
    } catch (err) {
        res.status(500).json({ error: "Failed to update department lab" });
    }
});

app.delete('/api/department-labs/:id', async (req, res) => {
    try {
        await DepartmentLab.findByIdAndDelete(req.params.id);
        res.json({ message: "Lab deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete department lab" });
    }
});


// Mission & Vision Routes
app.get('/api/mission-vision', async (req, res) => {
    const cached = getCache('mission-vision');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(missionVisionData);
    try {
        const data = await MissionVision.findOne();
        const result = data || missionVisionData;
        setCache('mission-vision', result);
        res.json(result);
    } catch (err) {
        console.error("Error fetching mission-vision:", err);
        res.json(missionVisionData);
    }
});

app.put('/api/mission-vision', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        // Update first document or create if it doesn't exist
        const data = await MissionVision.findOneAndUpdate({}, req.body, { new: true, upsert: true });
        clearCache('mission-vision');
        res.json(data);
    } catch (err) {
        console.error("Error updating mission-vision:", err);
        res.status(500).json({ error: "Failed to update Mission & Vision" });
    }
});

app.patch('/api/mission-vision', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const data = await MissionVision.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        clearCache('mission-vision');
        res.json(data);
    } catch (err) {
        console.error("Error patching mission-vision:", err);
        res.status(500).json({ error: "Failed to update Mission & Vision" });
    }
});

// Core Beliefs Routes
app.get('/api/core-beliefs', async (req, res) => {
    const cached = getCache('core-beliefs');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(coreBeliefsData);
    try {
        const beliefs = await CoreBelief.find();
        const data = beliefs.length ? beliefs : coreBeliefsData;
        setCache('core-beliefs', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching core-beliefs:", err);
        res.json(coreBeliefsData);
    }
});

app.post('/api/core-beliefs', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new CoreBelief(req.body);
        await item.save();
        clearCache('core-beliefs');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/core-beliefs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await CoreBelief.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('core-beliefs');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/core-beliefs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await CoreBelief.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('core-beliefs');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/core-beliefs/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await CoreBelief.findByIdAndDelete(req.params.id);
        clearCache('core-beliefs');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});

// Research Courses Routes
app.get('/api/research-courses', async (req, res) => {
    const cached = getCache('research-courses');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(researchCoursesData);
    try {
        const courses = await UGCourse.find({ category: 'Research' });
        const data = courses.length ? courses : researchCoursesData;
        setCache('research-courses', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching research-courses:", err);
        res.json(researchCoursesData);
    }
});

// Resource Routes
app.get('/api/resources', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const { category } = req.query;
        const query = category ? { category } : {};
        const resources = await Resource.find(query).sort({ date: -1 });
        res.json(resources);
    } catch (err) {
        console.error("Error fetching resources:", err);
        res.status(500).json({ error: "Failed to fetch resources" });
    }
});

app.post('/api/resources', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Resource(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create resource" });
    }
});

app.put('/api/resources/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Resource.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update resource" });
    }
});

app.patch('/api/resources/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Resource.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update resource" });
    }
});

app.delete('/api/resources/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Resource.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete resource" });
    }
});


// ResearchItem Routes
app.get('/api/research-items', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const { category } = req.query;
        // If category is provided, filter by it. "research" might be a catch-all?
        const query = category ? { category } : {};
        const items = await ResearchItem.find(query).sort({ _id: -1 });
        res.json(items);
    } catch (err) {
        console.error("Error fetching research items:", err);
        res.status(500).json({ error: "Failed to fetch research items" });
    }
});

app.post('/api/research-items', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new ResearchItem(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create research item" });
    }
});

app.put('/api/research-items/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await ResearchItem.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update research item" });
    }
});

app.patch('/api/research-items/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await ResearchItem.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update research item" });
    }
});

app.delete('/api/research-items/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await ResearchItem.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete research item" });
    }
});


// PageContent Routes
app.get('/api/pages', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const pages = await PageContent.find();
        res.json(pages);
    } catch (err) {
        console.error("Error fetching pages:", err);
        res.status(500).json({ error: "Failed to fetch pages" });
    }
});

app.get('/api/pages/:slug', async (req, res) => {
    if (!isConnected) {
        const page = pagesData.find(p => p.slug === req.params.slug);
        return page ? res.json(page) : res.status(404).json({ error: "Page not found" });
    }
    try {
        let page = await PageContent.findOne({ slug: req.params.slug });
        if (!page) {
            const fallback = pagesData.find(p => p.slug === req.params.slug);
            if (fallback) return res.json(fallback);
            return res.status(404).json({ error: "Page not found" });
        }
        res.json(page);
    } catch (err) {
        console.error("Error fetching page:", err);
        res.status(500).json({ error: "Failed to fetch page" });
    }
});

app.post('/api/pages', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new PageContent(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create page" });
    }
});

app.put('/api/pages/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PageContent.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update page" });
    }
});

app.patch('/api/pages/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PageContent.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update page" });
    }
});

app.delete('/api/pages/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PageContent.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete page" });
    }
});

// ==================== CAREER ENDPOINTS ====================
app.get('/api/careers', async (req, res) => {
    const cached = getCache('careers');
    if (cached) return res.json(cached);

    if (!isConnected) return res.json(careersData);
    try {
        const { status, type, department } = req.query;
        let query = {};

        if (status) query.status = status;
        if (type) query.type = type;
        if (department) query.department = department;

        const careers = await Career.find(query).sort({ postedDate: -1 });
        const data = careers.length ? careers : careersData;
        setCache('careers', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching careers:", err);
        res.json(careersData);
    }
});

const CAREER_ALLOWED_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const CAREER_ALLOWED_STATUSES = ['Active', 'Closed'];

const normalizeCareerTypeServer = (val) => {
    const raw = String(val || '').trim();
    if (!raw) return 'Full-time';
    const compact = raw.toLowerCase().replace(/[^a-z]/g, '');
    if (compact === 'fulltime' || compact === 'regular') return 'Full-time';
    if (compact === 'parttime') return 'Part-time';
    if (compact === 'contract' || compact === 'temporary') return 'Contract';
    if (compact === 'internship' || compact === 'intern') return 'Internship';
    return CAREER_ALLOWED_TYPES.find(t => t.toLowerCase() === raw.toLowerCase()) || null;
};

const normalizeCareerStatusServer = (val) => {
    const raw = String(val || '').trim();
    if (!raw) return 'Active';
    const lower = raw.toLowerCase();
    if (lower === 'active' || lower === 'open' || lower === 'published') return 'Active';
    if (lower === 'closed' || lower === 'inactive') return 'Closed';
    return CAREER_ALLOWED_STATUSES.find(s => s.toLowerCase() === lower) || null;
};

const normalizeCareerListField = (val) => {
    if (Array.isArray(val)) return val.map(v => String(v || '').trim()).filter(Boolean);
    if (typeof val === 'string') return val.split(/[\r\n;|]+/).map(v => v.trim()).filter(Boolean);
    return [];
};

const canManageCareersPortal = async (reqUser) => {
    if (!reqUser) return false;
    const role = String(reqUser.role || '').toLowerCase().trim();
    const portal = String(reqUser.portalKey || '').toLowerCase().trim();
    if (role === 'superadmin' || portal === 'careers_admin' || portal === 'master_admin') return true;
    if (isAdminRoleValue(role) && !SCOPED_SUB_PORTAL_KEYS.has(portal)) return true;

    const uid = reqUser.userId || reqUser.id || reqUser._id;
    if (!uid) return false;
    try {
        const dbUser = await User.findById(uid).select('role portalKey').lean();
        if (!dbUser) return false;
        const dbRole = String(dbUser.role || '').toLowerCase().trim();
        const dbPortal = String(dbUser.portalKey || '').toLowerCase().trim();
        if (dbRole === 'superadmin' || dbPortal === 'careers_admin' || dbPortal === 'master_admin') return true;
        return isAdminRoleValue(dbRole) && !SCOPED_SUB_PORTAL_KEYS.has(dbPortal);
    } catch {
        return false;
    }
};

app.post('/api/careers/bulk', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const allowed = await canManageCareersPortal(req.user);
        if (!allowed) {
            return res.status(403).json({ error: "Access denied. Career portal admin credentials required." });
        }

        const incomingJobs = Array.isArray(req.body?.jobs) ? req.body.jobs : null;
        if (!incomingJobs || incomingJobs.length === 0) {
            return res.status(400).json({ error: "Please provide a non-empty list of job postings." });
        }
        if (incomingJobs.length > 200) {
            return res.status(400).json({ error: "Maximum 200 job openings can be uploaded per batch." });
        }

        const docsToInsert = [];
        const rowErrors = [];

        incomingJobs.forEach((rawJob, idx) => {
            const title = String(rawJob?.title || '').trim();
            if (!title) {
                rowErrors.push(`Row ${idx + 1}: Job Title is required.`);
                return;
            }
            const type = normalizeCareerTypeServer(rawJob?.type);
            if (!type) {
                rowErrors.push(`Row ${idx + 1} (${title}): Invalid employment type "${rawJob?.type}".`);
                return;
            }
            const status = normalizeCareerStatusServer(rawJob?.status);
            if (!status) {
                rowErrors.push(`Row ${idx + 1} (${title}): Invalid status "${rawJob?.status}".`);
                return;
            }

            let closingDateObj;
            if (rawJob?.closingDate !== undefined && rawJob?.closingDate !== null && String(rawJob.closingDate).trim() !== '') {
                const parsedDate = new Date(rawJob.closingDate);
                if (Number.isNaN(parsedDate.getTime())) {
                    rowErrors.push(`Row ${idx + 1} (${title}): Invalid closingDate "${rawJob.closingDate}".`);
                    return;
                }
                closingDateObj = parsedDate;
            }

            docsToInsert.push({
                title,
                department: String(rawJob?.department || '').trim() || 'Computer Science & Engineering',
                location: String(rawJob?.location || '').trim() || 'Navakkarai, Coimbatore, Tamil Nadu',
                type,
                salary: String(rawJob?.salary || '').trim() || 'As per AICTE / 7th Pay Norms',
                status,
                description: String(rawJob?.description || '').trim(),
                requirements: normalizeCareerListField(rawJob?.requirements),
                responsibilities: normalizeCareerListField(rawJob?.responsibilities),
                ...(closingDateObj ? { closingDate: closingDateObj } : {})
            });
        });

        if (rowErrors.length > 0) {
            return res.status(400).json({
                error: rowErrors[0],
                errors: rowErrors
            });
        }

        const created = await Career.insertMany(docsToInsert, { ordered: true });
        clearCache('careers');
        res.status(201).json({
            success: true,
            insertedCount: created.length,
            careers: created
        });
    } catch (err) {
        console.error("Bulk careers upload error:", err);
        res.status(500).json({ error: "Failed to bulk upload career openings" });
    }
});

app.get('/api/careers/:id', async (req, res) => {
    if (!isConnected) {
        const career = careersData.find(c => c._id === req.params.id);
        return res.json(career || {});
    }
    try {
        const career = await Career.findById(req.params.id);
        res.json(career);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch career" });
    }
});

app.post('/api/careers', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const career = new Career(req.body);
        await career.save();
        clearCache('careers');
        res.status(201).json(career);
    } catch (err) {
        res.status(500).json({ error: "Failed to create career" });
    }
});

app.put('/api/careers/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const career = await Career.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('careers');
        res.json(career);
    } catch (err) {
        res.status(500).json({ error: "Failed to update career" });
    }
});

app.patch('/api/careers/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const career = await Career.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('careers');
        res.json(career);
    } catch (err) {
        res.status(500).json({ error: "Failed to update career" });
    }
});

app.delete('/api/careers/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Career.findByIdAndDelete(req.params.id);
        clearCache('careers');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete career" });
    }
});

// Local store for offline mode
let localApplicationsStore = [];

const JOB_APPLICATION_STATUSES = ['Pending', 'Shortlisted', 'Interviewed', 'Hired', 'Rejected'];
const TRACKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const escapeTrackingRegex = (val) => String(val || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildRandomTrackingCode = (length = 6) => {
    let out = '';
    for (let i = 0; i < length; i++) {
        out += TRACKING_CODE_ALPHABET[crypto.randomInt(0, TRACKING_CODE_ALPHABET.length)];
    }
    return out;
};

const generateUniqueJobTrackingId = async (useDb = isConnected) => {
    const year = new Date().getFullYear();
    for (let attempt = 0; attempt < 10; attempt++) {
        const suffixLen = attempt < 6 ? 6 : 8;
        const candidate = `ECET-JOB-${year}-${buildRandomTrackingCode(suffixLen)}`;
        if (useDb) {
            const exists = await JobApplication.findOne({ trackingId: candidate });
            if (!exists) return candidate;
        } else {
            const exists = localApplicationsStore.some(
                a => String(a.trackingId || '').toUpperCase() === candidate
            );
            if (!exists) return candidate;
        }
    }
    return `ECET-JOB-${year}-${Date.now().toString(36).toUpperCase()}`;
};

const sanitizeTrackedJobApplication = (app) => ({
    trackingId: app.trackingId || '',
    fullName: app.fullName || app.name || 'Applicant',
    position: app.position || app.designation || app.postAppliedFor || 'Faculty / Staff',
    department: app.department || 'General',
    status: app.status || 'Pending',
    statusRemarks: app.statusRemarks || '',
    submittedAt: app.submittedAt || null,
    statusUpdatedAt: app.statusUpdatedAt || app.submittedAt || null
});

const buildJobApplicationStatusUpdate = (body = {}) => {
    const updateData = { ...body };
    if (updateData.trackingId !== undefined) {
        delete updateData.trackingId;
    }
    if (updateData.status !== undefined) {
        const normalized = JOB_APPLICATION_STATUSES.find(
            s => s.toLowerCase() === String(updateData.status).trim().toLowerCase()
        );
        if (!normalized) {
            const err = new Error(`Invalid status. Allowed values: ${JOB_APPLICATION_STATUSES.join(', ')}`);
            err.status = 400;
            throw err;
        }
        updateData.status = normalized;
        updateData.statusUpdatedAt = new Date();
    }
    if (updateData.statusRemarks !== undefined) {
        updateData.statusRemarks = String(updateData.statusRemarks || '').trim();
        updateData.statusUpdatedAt = new Date();
    }
    return updateData;
};

app.post('/api/job-applications', (req, res) => {
    const uploader = isAwsStorageConfigured() ? uploadS3 : upload;
    const uploadApplicationFiles = uploader.fields([
        { name: 'resume', maxCount: 1 },
        { name: 'photo', maxCount: 1 }
    ]);

    uploadApplicationFiles(req, res, async (err) => {
        if (err) {
            console.error("Upload Error in Job Application:", err);
            return res.status(400).json({ success: false, message: "File Upload Failed: " + err.message });
        }

        const resumeFileObj = req.files?.resume?.[0] || null;
        const photoFileObj = req.files?.photo?.[0] || null;

        let applicationData;
        if (req.body.data) {
            try {
                applicationData = JSON.parse(req.body.data);
            } catch (e) {
                console.error("JSON Parse Error:", e, req.body.data);
                return res.status(400).json({ success: false, message: "Invalid JSON data provided" });
            }
        } else {
            applicationData = { ...req.body };
        }

        if (photoFileObj) {
            if (!/^image\/(jpeg|jpg|png|webp)$/i.test(photoFileObj.mimetype || '')) {
                return res.status(400).json({
                    success: false,
                    message: "Applicant photo must be a JPG, JPEG, PNG, or WEBP image."
                });
            }
            if (photoFileObj.size > 5 * 1024 * 1024) {
                return res.status(400).json({
                    success: false,
                    message: "Applicant photo size must not exceed 5 MB."
                });
            }
            applicationData.photoUrl = getUploadedFileUrl(req, photoFileObj);
        }

        if (!applicationData.photoUrl) {
            return res.status(400).json({
                success: false,
                message: "Applicant passport-size photo is mandatory. Please upload your photo."
            });
        }

        if (resumeFileObj) {
            applicationData.resumeUrl = getUploadedFileUrl(req, resumeFileObj);
        }

        if (!isConnected) {
            console.log("DB Offline: Saving application to local memory");
            try {
                const trackingId = await generateUniqueJobTrackingId(false);
                const now = new Date();
                applicationData._id = "local_" + Date.now();
                applicationData.trackingId = trackingId;
                applicationData.status = 'Pending';
                applicationData.statusUpdatedAt = now;
                applicationData.submittedAt = now;

                localApplicationsStore.push(applicationData);
                return res.status(201).json({
                    success: true,
                    message: "Application submitted (Offline Mode)",
                    trackingId,
                    data: sanitizeTrackedJobApplication(applicationData)
                });
            } catch (err) {
                console.error(err);
                return res.status(500).json({ success: false, message: "Failed to save locally" });
            }
        }

        try {
            if (!resumeFileObj && !applicationData.resumeUrl) {
                console.warn("No resume file received");
            }

            const now = new Date();
            let trackingId = await generateUniqueJobTrackingId(true);
            applicationData.trackingId = trackingId;
            applicationData.status = 'Pending';
            applicationData.statusRemarks = '';
            applicationData.statusUpdatedAt = now;
            applicationData.submittedAt = now;

            console.log("Processing Application for:", applicationData.fullName, "Tracking ID:", trackingId);

            let application = new JobApplication(applicationData);
            try {
                await application.save();
            } catch (saveErr) {
                if (saveErr && saveErr.code === 11000) {
                    trackingId = await generateUniqueJobTrackingId(true);
                    applicationData.trackingId = trackingId;
                    application = new JobApplication(applicationData);
                    await application.save();
                } else {
                    throw saveErr;
                }
            }

            // --- Send Email Notifications ---
            try {
                const appliedRole = applicationData.positionAppliedFor || applicationData.postAppliedFor || applicationData.designation || applicationData.position || 'Faculty / Staff';
                const adminMail = {
                    to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                    subject: `[${trackingId}] New Job Application Received - ${applicationData.fullName}`,
                    html: `
                        <h2>New Job Application Received</h2>
                        <p><strong>Tracking ID:</strong> <span style="font-family:monospace;font-weight:bold;">${trackingId}</span></p>
                        <p><strong>FullName:</strong> ${applicationData.fullName}</p>
                        <p><strong>Email:</strong> ${applicationData.email}</p>
                        <p><strong>Position Applied For:</strong> ${appliedRole}</p>
                        ${applicationData.photoUrl ? `<p><strong>Applicant Photo:</strong> <a href="${applicationData.photoUrl}">${applicationData.photoUrl}</a></p>` : ''}
                        <p><strong>Resume URL:</strong> <a href="${applicationData.resumeUrl}">${applicationData.resumeUrl}</a></p>
                        <hr />
                        <p>This is an automated notification from the EASA College website.</p>
                    `
                };

                const userMail = {
                    to: applicationData.email,
                    subject: `Job Application Received [${trackingId}] - EASA College HR`,
                    html: `
                        <div style="font-family: sans-serif; line-height: 1.6; color: #333;">
                            <h2>Hello ${applicationData.fullName},</h2>
                            <p>Thank you for applying for a position at <strong>EASA College of Engineering and Technology</strong>.</p>
                            <div style="background:#f8fafc;padding:12px 16px;border-radius:8px;border:1px solid #e2e8f0;margin:14px 0;">
                                <p style="margin:4px 0;"><strong>Unique Tracking ID:</strong> <span style="font-family:monospace;font-size:1.1rem;color:#1B2A6B;font-weight:bold;">${trackingId}</span></p>
                                <p style="margin:4px 0;"><strong>Position:</strong> ${appliedRole}</p>
                                <p style="margin:4px 0;"><strong>Current Status:</strong> Pending</p>
                            </div>
                            <p>Please save your Tracking ID to check your live application status anytime on the EASA College Careers page.</p>
                            <p>Best regards,<br/><strong>Human Resources Dept<br/>EASA College</strong></p>
                        </div>
                    `
                };

                await Promise.all([
                    sendEmail(adminMail),
                    sendEmail(userMail)
                ]);
                console.log("Job application notification emails sent successfully");
            } catch (mailErr) {
                console.error("Failed to send job application email notifications:", mailErr.message);
            }

            res.status(201).json({
                success: true,
                message: "Application submitted successfully",
                trackingId: application.trackingId,
                data: sanitizeTrackedJobApplication(application)
            });
        } catch (err) {
            console.error("Job Application Error:", err);
            res.status(500).json({ success: false, message: "Failed to submit application: " + err.message });
        }
    });
});

// Public endpoint to track career application status strictly by unique Tracking ID
app.get('/api/job-applications/track/:trackingId', async (req, res) => {
    try {
        const cleanId = String(req.params.trackingId || '').trim().toUpperCase();
        if (!cleanId || cleanId.length < 4) {
            return res.status(400).json({
                success: false,
                error: 'Please enter a valid Tracking ID (e.g. ECET-JOB-2026-XXXXXX).'
            });
        }

        if (!isConnected) {
            const match = localApplicationsStore.find(
                a => String(a.trackingId || '').trim().toUpperCase() === cleanId
            );
            if (!match) {
                return res.status(404).json({
                    success: false,
                    error: `No application found with Tracking ID "${cleanId}".`
                });
            }
            return res.json({
                success: true,
                application: sanitizeTrackedJobApplication(match)
            });
        }

        const safeProjection = 'trackingId fullName name postAppliedFor position designation department status statusRemarks statusUpdatedAt submittedAt';
        const match = await JobApplication.findOne({
            trackingId: { $regex: new RegExp(`^${escapeTrackingRegex(cleanId)}$`, 'i') }
        }).select(safeProjection);

        if (!match) {
            return res.status(404).json({
                success: false,
                error: `No application found with Tracking ID "${cleanId}".`
            });
        }

        res.json({
            success: true,
            application: sanitizeTrackedJobApplication(match)
        });
    } catch (err) {
        console.error('Job application tracking error:', err);
        res.status(500).json({ success: false, error: 'Failed to check application status' });
    }
});

app.get('/api/job-applications', async (req, res) => {
    if (!isConnected) {
        return res.json(localApplicationsStore.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)));
    }
    try {
        const applications = await JobApplication.find().sort({ submittedAt: -1 });
        // Backfill missing unique tracking IDs on legacy records so every row is trackable
        for (const appDoc of applications) {
            if (!appDoc.trackingId) {
                const newTrackingId = await generateUniqueJobTrackingId(true);
                appDoc.trackingId = newTrackingId;
                if (!appDoc.status) appDoc.status = 'Pending';
                if (!appDoc.statusUpdatedAt) appDoc.statusUpdatedAt = appDoc.submittedAt || new Date();
                if (typeof appDoc.save === 'function') {
                    await appDoc.save();
                } else if (typeof JobApplication.updateOne === 'function') {
                    await JobApplication.updateOne(
                        { _id: appDoc._id },
                        { $set: { trackingId: newTrackingId, status: appDoc.status, statusUpdatedAt: appDoc.statusUpdatedAt } }
                    );
                }
            }
        }
        res.json(applications);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch applications" });
    }
});

app.put('/api/job-applications/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updateData = buildJobApplicationStatusUpdate(req.body);
        const item = await JobApplication.findByIdAndUpdate(req.params.id, updateData, { new: true });
        if (!item) return res.status(404).json({ error: "Application not found" });
        res.json(item);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to update application" });
    }
});

app.patch('/api/job-applications/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updateData = buildJobApplicationStatusUpdate(req.body);
        const item = await JobApplication.findByIdAndUpdate(req.params.id, { $set: updateData }, { new: true });
        if (!item) return res.status(404).json({ error: "Application not found" });
        res.json(item);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message || "Failed to update application" });
    }
});

app.delete('/api/job-applications/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await JobApplication.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete application" });
    }
});

// ==================== INSTITUTE MILESTONE ENDPOINTS ====================
app.get('/api/institute-milestones', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await InstituteMilestone.find().sort({ year: -1 });
        res.json(items);
    } catch (err) {
        console.error("Error fetching milestones:", err);
        res.status(500).json({ error: "Failed to fetch milestones" });
    }
});

app.post('/api/institute-milestones', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new InstituteMilestone(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create milestone" });
    }
});

app.put('/api/institute-milestones/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await InstituteMilestone.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update milestone" });
    }
});

app.patch('/api/institute-milestones/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await InstituteMilestone.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update milestone" });
    }
});

app.delete('/api/institute-milestones/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await InstituteMilestone.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete milestone" });
    }
});

// ==================== PAGE CONTENT APIs ====================

app.get('/api/pages', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const pages = await PageContent.find().select('-content -sections'); // List view (lightweight)
        res.json(pages);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch pages" });
    }
});

app.get('/api/pages/:slug', async (req, res) => {
    if (!isConnected) {
        const fallback = pagesData.find(p => p.slug === req.params.slug);
        return fallback ? res.json(fallback) : res.status(404).json({ error: "Page not found" });
    }
    try {
        let page = await PageContent.findOne({ slug: req.params.slug });
        if (!page) {
            const fallback = pagesData.find(p => p.slug === req.params.slug);
            if (fallback) return res.json(fallback);
            return res.status(404).json({ error: "Page not found" });
        }
        res.json(page);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch page" });
    }
});

app.post('/api/pages', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const page = new PageContent(req.body);
        await page.save();
        res.status(201).json(page);
    } catch (err) {
        res.status(500).json({ error: "Failed to create page" });
    }
});

app.put('/api/pages/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const page = await PageContent.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(page);
    } catch (err) {
        res.status(500).json({ error: "Failed to update page" });
    }
});

app.delete('/api/pages/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PageContent.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete page" });
    }
});

// ==================== NEW PAGE SPECIFIC APIs ====================

// Helper for Singletons
const handleSingleton = async (Model, req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        let item = await Model.findOne();
        if (!item) {
            item = new Model(req.body);
            await item.save();
        } else {
            // Update existing
            Object.assign(item, req.body);
            await item.save();
        }
        clearCache(`singleton_${Model.modelName}`);
        res.json(item);
    } catch (err) {
        console.error(`Error updating singleton ${Model.modelName}:`, err);
        res.status(500).json({ error: "Failed to update content" });
    }
};

const getSingleton = async (Model, req, res) => {
    const cacheKey = `singleton_${Model.modelName}`;
    const cached = getCache(cacheKey);
    if (cached) return res.json(cached);

    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Model.findOne().lean();
        const data = item || {};
        setCache(cacheKey, data, 300);
        res.json(data);
    } catch (err) {
        console.error(`Error fetching singleton ${Model.modelName}:`, err);
        res.status(500).json({ error: "Failed to fetch content" });
    }
};

// Institution
app.get('/api/institution', (req, res) => getSingleton(Institution, req, res));
app.post('/api/institution', (req, res) => handleSingleton(Institution, req, res));
app.put('/api/institution', (req, res) => handleSingleton(Institution, req, res));
app.patch('/api/institution', (req, res) => handleSingleton(Institution, req, res));

// Infrastructure
app.get('/api/infrastructure', (req, res) => getSingleton(Infrastructure, req, res));
app.post('/api/infrastructure', (req, res) => handleSingleton(Infrastructure, req, res));
app.put('/api/infrastructure', (req, res) => handleSingleton(Infrastructure, req, res));
app.patch('/api/infrastructure', (req, res) => handleSingleton(Infrastructure, req, res));

// Sustainability
app.get('/api/sustainability', (req, res) => getSingleton(Sustainability, req, res));
app.post('/api/sustainability', (req, res) => handleSingleton(Sustainability, req, res));
app.put('/api/sustainability', (req, res) => handleSingleton(Sustainability, req, res));
app.patch('/api/sustainability', (req, res) => handleSingleton(Sustainability, req, res));

// Community Outreach
app.get('/api/community-outreach', (req, res) => getSingleton(CommunityOutreach, req, res));
app.post('/api/community-outreach', (req, res) => handleSingleton(CommunityOutreach, req, res));
app.put('/api/community-outreach', (req, res) => handleSingleton(CommunityOutreach, req, res));
app.patch('/api/community-outreach', (req, res) => handleSingleton(CommunityOutreach, req, res));


// ==================== ALUMNI REGISTRATION ENDPOINTS ====================

app.post('/api/alumni', (req, res) => {
    const uploadPhoto = uploadS3.single('photo');

    uploadPhoto(req, res, async (err) => {
        if (err) {
            console.error("Upload Error in Alumni Registration:", err);
            return res.status(400).json({ success: false, message: "File Upload Failed: " + err.message });
        }

        if (!isConnected) return res.status(503).json({ error: "Database not connected" });

        try {
            let alumniData;
            if (req.body.data) {
                try {
                    alumniData = JSON.parse(req.body.data);
                } catch (e) {
                    return res.status(400).json({ success: false, message: "Invalid JSON data provided" });
                }
            } else {
                alumniData = req.body;
            }

            if (req.file) {
                alumniData.photoUrl = req.file.location;
            }

            // --- Generate Automated Alumni ID ---
            // Format: ECET + [Year] + [Sequence] (e.g., ECET20230005)
            let passoutYear = new Date().getFullYear().toString(); // Default to current year
            if (alumniData.batch) {
                const yearMatches = alumniData.batch.match(/20\d{2}/g);
                if (yearMatches && yearMatches.length > 0) {
                    passoutYear = yearMatches[yearMatches.length - 1]; // Take the last mentioned year (usually passout year)
                }
            }

            // Count existing alumni for this specific year to get the next sequence number
            const countInYear = await Alumni.countDocuments({
                alumniId: { $regex: `^ECET${passoutYear}` }
            });
            const sequence = (countInYear + 1).toString().padStart(4, '0');
            alumniData.alumniId = `ECET${passoutYear}${sequence}`;
            // ------------------------------------

            const alumni = new Alumni(alumniData);
            await alumni.save();

            // --- Send Email Notifications ---
            try {
                const adminMail = {
                    to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                    subject: `New Alumni Registration - ${alumniData.fullName}`,
                    html: `
                        <h2>New Alumni Registration Received</h2>
                        <p><strong>Name:</strong> ${alumniData.fullName}</p>
                        <p><strong>Email:</strong> ${alumniData.email}</p>
                        <p><strong>Batch:</strong> ${alumniData.batch}</p>
                        <p><strong>Department:</strong> ${alumniData.department}</p>
                        <p><strong>Alumni ID:</strong> ${alumniData.alumniId}</p>
                        <hr />
                        <p>This is an automated notification from the EASA College website.</p>
                    `
                };

                const userMail = {
                    to: alumniData.email,
                    subject: `Alumni Registration Successful - EASA College`,
                    html: `
                        <div style="font-family: sans-serif; line-height: 1.6; color: #333;">
                            <h2>Welcome back, ${alumniData.fullName}!</h2>
                            <p>Thank you for registering in the <strong>EASA College Alumni Association</strong>.</p>
                            <p>Your registration is successful. Your Alumni ID is: <strong>${alumniData.alumniId}</strong>.</p>
                            <p>We are excited to have you as part of our global alumni network. Stay tuned for upcoming events and newsletters!</p>
                            <p>Best regards,<br/><strong>Alumni Relations<br/>EASA College</strong></p>
                        </div>
                    `
                };

                await Promise.all([
                    sendEmail(adminMail),
                    sendEmail(userMail)
                ]);
                console.log("Alumni registration notification emails sent successfully");
            } catch (mailErr) {
                console.error("Failed to send alumni email notifications:", mailErr.message);
            }

            res.status(201).json({ success: true, message: "Registration successful", alumni });
        } catch (err) {
            console.error("Alumni Registration Error:", err);
            res.status(500).json({ success: false, message: "Failed to register: " + err.message });
        }
    });
});

app.get('/api/alumni', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const alumni = await Alumni.find().sort({ registeredAt: -1 });
        res.json(alumni);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch alumni" });
    }
});

app.put('/api/alumni/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const alumni = await Alumni.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(alumni);
    } catch (err) {
        res.status(500).json({ error: "Failed to update alumni" });
    }
});

app.patch('/api/alumni/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const alumni = await Alumni.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(alumni);
    } catch (err) {
        res.status(500).json({ error: "Failed to update alumni" });
    }
});

app.delete('/api/alumni/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Alumni.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete alumni" });
    }
});

// ==================== ENQUIRY ENDPOINTS ====================

app.post(['/api/enquiry', '/api/enquiries'], async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Enquiry(req.body);
        await item.save();

        // --- Send Email Notifications ---
        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New Website Enquiry - ${req.body.name}`,
                html: `
                    <h2>New Enquiry Received</h2>
                    <p><strong>Name:</strong> ${req.body.name}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Phone:</strong> ${req.body.phone}</p>
                    <p><strong>Course / Interest:</strong> ${req.body.course || req.body.category || 'General'}</p>
                    <p><strong>Message/Query:</strong> ${req.body.message || 'No message provided'}</p>
                    <hr />
                    <p>This is an automated notification from the EASA College website.</p>
                `
            };

            const userMail = {
                to: req.body.email,
                subject: `Thank you for contacting EASA College`,
                html: `
                    <div style="font-family: sans-serif; line-height: 1.6; color: #333;">
                        <h2>Hi ${req.body.name},</h2>
                        <p>Thank you for reaching out to <strong>EASA College of Engineering and Technology</strong>.</p>
                        <p>We have received your enquiry regarding: <em>"${req.body.message || 'No specific message'}"</em>.</p>
                        <p>One of our representatives will contact you shortly to assist you further.</p>
                        <p>Best regards,<br/><strong>Support Team<br/>EASA College</strong></p>
                    </div>
                `
            };

            await Promise.all([
                sendEmail(adminMail),
                sendEmail(userMail)
            ]);
            console.log("Enquiry notification emails sent successfully");
        } catch (mailErr) {
            console.error("Failed to send enquiry email notifications:", mailErr.message);
        }

        res.status(201).json({ success: true, message: "Enquiry submitted successfully" });
    } catch (err) {
        console.error("Enquiry Error:", err);
        res.status(500).json({ error: "Failed to submit enquiry" });
    }
});

app.get(['/api/enquiry', '/api/enquiries'], async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await Enquiry.find().sort({ submittedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch enquiries" });
    }
});

app.put(['/api/enquiry/:id', '/api/enquiries/:id'], async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Enquiry.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update enquiry" });
    }
});

app.patch(['/api/enquiry/:id', '/api/enquiries/:id'], async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Enquiry.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update enquiry" });
    }
});

app.delete(['/api/enquiry/:id', '/api/enquiries/:id'], async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Enquiry.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete enquiry" });
    }
});


// Ticker Alert Routes (Moved outside require.main)
app.get('/api/ticker-alerts', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const alerts = await TickerAlert.find({ isActive: true }).sort({ createdAt: -1 });
        res.json(alerts);
    } catch (err) {
        console.error("Error fetching ticker alerts:", err);
        res.status(500).json({ error: "Failed to fetch alerts" });
    }
});

app.post('/api/ticker-alerts', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new TickerAlert(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create alert" });
    }
});

app.put('/api/ticker-alerts/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await TickerAlert.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update alert" });
    }
});

app.patch('/api/ticker-alerts/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await TickerAlert.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update alert" });
    }
});

app.delete('/api/ticker-alerts/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await TickerAlert.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete alert" });
    }
});

// Popup Alert Routes
app.get('/api/popup-alert', async (req, res) => {
    if (!isConnected) return res.json({});
    try {
        const item = await PopupAlert.findOne();
        // If not found, return empty object (frontend handles default)
        res.json(item || {});
    } catch (err) {
        console.error("Error fetching popup alert:", err);
        res.status(500).json({ error: "Failed to fetch popup alert" });
    }
});

app.post('/api/popup-alert', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        // Upsert: replace/create the single popup setting
        const item = await PopupAlert.findOneAndUpdate({}, req.body, { new: true, upsert: true, setDefaultsOnInsert: true });
        res.json(item);
    } catch (err) {
        console.error("Error updating popup alert:", err);
        res.status(500).json({ error: "Failed to update popup alert" });
    }
});

// --- Sports API Routes ---
app.get('/api/sports', async (req, res) => {
    try {
        const cached = getCache('sports');
        if (cached) return res.json(cached);

        if (!isConnected) return res.json(sportsData);

        const items = await Sport.find();
        const data = items.length ? items : sportsData;
        setCache('sports', data);
        res.json(data);
    } catch (err) {
        console.error("Error fetching sports:", err);
        res.json(sportsData);
    }
});

app.post('/api/sports', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Sport(req.body);
        await item.save();
        clearCache('sports');
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create item" });
    }
});

app.put('/api/sports/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Sport.findByIdAndUpdate(req.params.id, req.body, { new: true });
        clearCache('sports');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.patch('/api/sports/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Sport.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        clearCache('sports');
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update item" });
    }
});

app.delete('/api/sports/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Sport.findByIdAndDelete(req.params.id);
        clearCache('sports');
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete item" });
    }
});


// ==================== UNIFIED HERO MANAGER ====================
app.get('/api/all-heroes', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const heroes = [];


        // 1. Library
        const lib = await LibraryData.findOne();
        if (lib) {
            console.log("[DEBUG] /api/all-heroes: Library Image:", lib.overview?.image);
            heroes.push({
                id: lib._id,
                type: 'library',
                title: 'Central Library',
                slug: 'library',
                image: lib.overview?.image || ''
            });
        }


        // 2. Dynamic Pages
        const pages = await PageContent.find({}, 'title slug heroImage');
        pages.forEach(p => {
            // Skip 'library' as it is handled by LibraryData
            if (p.slug === 'library') return;

            heroes.push({
                id: p._id,
                type: 'page',
                title: p.title,
                slug: p.slug,
                image: p.heroImage || ''
            });
        });

        // 3. Departments
        const depts = await Department.find({}, 'name slug heroImage');
        depts.forEach(d => {
            heroes.push({
                id: d._id,
                type: 'department',
                title: d.name,
                slug: d.slug,
                image: d.heroImage || ''
            });
        });

        // 3.5 Singletons
        const singletons = [
            { model: Institution, slug: 'institution', title: 'Institution' },
            { model: Sustainability, slug: 'sustainability', title: 'Sustainability' },
            { model: CommunityOutreach, slug: 'community-outreach', title: 'Community Outreach' },
            { model: PlacementPage, slug: 'placement', title: 'Placement' }
        ];

        for (const s of singletons) {
            const data = await s.model.findOne();
            if (data) {
                heroes.push({
                    id: data._id,
                    type: s.slug,
                    title: data.title || s.title,
                    subtitle: data.subtitle || '',
                    slug: s.slug,
                    image: data.heroImage || ''
                });
            }
        }

        // 4. Global Page Heroes (The new catch-all model)
        const globalHeroes = await PageHero.find();
        globalHeroes.forEach(gh => {
            // Find if already exists in list (for example, if a department hero was also added to PageHero)
            const idx = heroes.findIndex(h => h.slug === gh.pageKey || h.id?.toString() === gh._id.toString());
            if (idx > -1) {
                heroes[idx] = {
                    ...heroes[idx],
                    title: gh.title || heroes[idx].title,
                    subtitle: gh.subtitle || heroes[idx].subtitle,
                    image: gh.image || heroes[idx].image,
                    isGlobal: true,
                    heroId: gh._id
                };
            } else {
                heroes.push({
                    id: gh._id,
                    type: 'global',
                    title: gh.title || gh.pageKey,
                    slug: gh.pageKey,
                    image: gh.image || '',
                    subtitle: gh.subtitle || '',
                    isGlobal: true
                });
            }
        });

        // 5. Add Placeholders for common pages that might not have a record yet
        const commonPages = [
            { slug: 'scholarships', title: 'Scholarships' },
            { slug: 'careers', title: 'Careers' },
            { slug: 'gallery', title: 'Photo Gallery' },
            { slug: 'video-gallery', title: 'Video Gallery' },
            { slug: 'virtual-tour', title: 'Virtual Tour' },
            { slug: 'grievance', title: 'Grievance Redressal' },
            { slug: 'professional-chapters', title: 'Professional Chapters' },
            { slug: 'news', title: 'News & Events' },
            { slug: 'admission', title: 'Admissions' }
        ];

        commonPages.forEach(p => {
            if (!heroes.some(h => h.slug === p.slug)) {
                heroes.push({
                    id: p.slug,
                    type: 'placeholder',
                    title: p.title,
                    slug: p.slug,
                    image: '',
                    subtitle: ''
                });
            }
        });

        res.json(heroes);
    } catch (err) {
        console.error("Error fetching all heroes:", err);
        res.status(500).json({ error: "Failed to fetch heroes" });
    }
});

app.put('/api/update-hero', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { type, id, slug, image, title, subtitle } = req.body;
        console.log(`[DEBUG] update-hero request for type: ${type}, slug: ${slug}`);

        if (type === 'library') {
            const lib = await LibraryData.findOne();
            if (lib) {
                if (!lib.overview) lib.overview = {};
                if (image) lib.overview.image = image;
                if (title) lib.title = title;
                lib.markModified('overview');
                await lib.save();
                return res.json({ success: true });
            }
        } else if (type === 'page') {
            await PageContent.findByIdAndUpdate(id, { heroImage: image, title, subtitle });
            return res.json({ success: true });
        } else if (['institution', 'infrastructure', 'sustainability', 'community-outreach'].includes(type)) {
            const models = { institution: Institution, infrastructure: Infrastructure, sustainability: Sustainability, 'community-outreach': CommunityOutreach };
            await models[type].findOneAndUpdate({}, { heroImage: image, title, subtitle });
            return res.json({ success: true });
        } else if (type === 'placement') {
            await PlacementPage.findOneAndUpdate({}, { heroImage: image, title, subtitle });
            return res.json({ success: true });
        } else if (type === 'department') {
            await Department.findByIdAndUpdate(id, { heroImage: image, name: title });
            return res.json({ success: true });
        } else if (type === 'global' || type === 'placeholder') {
            const updated = await PageHero.findOneAndUpdate(
                { pageKey: slug },
                { title, subtitle, image, updatedAt: Date.now() },
                { new: true, upsert: true }
            );
            return res.json({ success: true, updated });
        }

        res.status(400).json({ error: "Invalid type or item not found" });
    } catch (err) {
        console.error("Error updating hero:", err);
        res.status(500).json({ error: "Failed to update hero" });
    }
});

// --- Library Routes ---
app.get('/api/library', async (req, res) => {
    if (!isConnected) return res.json(DEFAULT_LIBRARY_DATA);
    try {
        const data = await LibraryData.findOne().lean();
        res.json(mergeLibraryWithDefaults(data));
    } catch (err) {
        console.error('Error fetching library data:', err);
        res.json(DEFAULT_LIBRARY_DATA);
    }
});

app.put('/api/library', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        // Upsert: update if exists, insert if not
        const { _id, ...updateData } = req.body || {};
        const data = await LibraryData.findOneAndUpdate({}, updateData, { new: true, upsert: true });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/library', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { _id, ...updateData } = req.body || {};
        const data = await LibraryData.findOneAndUpdate({}, { $set: updateData }, { new: true, upsert: true });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Singleton PATCH Routes ---
app.patch('/api/institution', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Institution.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/infrastructure', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Infrastructure.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/sustainability', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Sustainability.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/community-outreach', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await CommunityOutreach.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/virtual-tour', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await VirtualTour.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/popup-alert', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PopupAlert.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});


// --- Scholarship Routes ---
app.get('/api/scholarships', async (req, res) => {
    try {
        const scholarships = await Scholarship.find();
        res.json(scholarships);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/scholarships', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const scholarship = new Scholarship(req.body);
        await scholarship.save();
        res.status(201).json(scholarship);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/scholarships/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const scholarship = await Scholarship.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(scholarship);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/scholarships/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const scholarship = await Scholarship.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(scholarship);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/scholarships/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        await Scholarship.findByIdAndDelete(req.params.id);
        res.json({ message: 'Deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

if (require.main === module) {
    app.listen(port, () => {
        console.log(`🚀 Server running at ${BASE_URL || 'http://localhost:' + port} (port ${port})`);
    });
}

app.get('/api/placement-page', async (req, res) => {
    const cached = getCache('placement-page');
    if (cached) return res.json(cached);

    try {
        const data = await PlacementPage.findOne().lean();
        if (!data) return res.json(placementPageData);
        setCache('placement-page', data, 300);
        res.json(data);
    } catch (err) {
        console.error("Error fetching placement-page:", err);
        res.json(placementPageData);
    }
});

app.put('/api/placement-page', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        console.log("Updating placement-page. Payload keys:", Object.keys(req.body));
        let item = await PlacementPage.findOne();
        const { _id, ...updateData } = req.body;

        if (item) {
            item = await PlacementPage.findByIdAndUpdate(item._id, updateData, { new: true });
        } else {
            item = new PlacementPage(updateData);
            await item.save();
        }
        clearCache('placement-page');
        res.json(item);
    } catch (err) {
        console.error("Error updating placement-page:", err);
        res.status(500).json({
            error: "Failed to update placement page",
            details: err.message,
            stack: err.stack
        });
    }
});

app.patch('/api/placement-page', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PlacementPage.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        clearCache('placement-page');
        res.json(item);
    } catch (err) {
        console.error("Error patching placement-page:", err);
        res.status(500).json({ error: "Failed to update placement page" });
    }
});

// ==================== VIDEO GALLERY APIs ====================
app.get('/api/video-gallery', async (req, res) => {
    const cached = getCache('video-gallery');
    if (cached) return res.json(cached);

    try {
        const videos = await VideoGallery.find().sort({ createdAt: -1 }).lean();
        setCache('video-gallery', videos, 300);
        res.json(videos);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch videos" });
    }
});

app.post('/api/video-gallery', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const video = new VideoGallery(req.body);
        await video.save();
        res.status(201).json(video);
    } catch (err) {
        res.status(500).json({ error: "Failed to add video" });
    }
});

app.put('/api/video-gallery/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const video = await VideoGallery.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(video);
    } catch (err) {
        res.status(500).json({ error: "Failed to update video" });
    }
});

app.patch('/api/video-gallery/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const video = await VideoGallery.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(video);
    } catch (err) {
        res.status(500).json({ error: "Failed to update video" });
    }
});

app.delete('/api/video-gallery/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await VideoGallery.findByIdAndDelete(req.params.id);
        res.json({ message: "Video deleted" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete video" });
    }
});

// ==================== YOUTUBE DATA API v3 INTEGRATION ====================
let youtubeCache = {
    data: null,
    lastFetched: 0,
    ttl: 30 * 60 * 1000 // 30 minutes in-memory caching
};

const extractYouTubeIdFromUrl = (url) => {
    if (!url) return null;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : url;
};

app.get('/api/youtube/videos', async (req, res) => {
    const limit = parseInt(req.query.limit) || 6;
    const now = Date.now();

    // If cache is fresh, serve from memory
    if (youtubeCache.data && (now - youtubeCache.lastFetched < youtubeCache.ttl)) {
        return res.json({
            success: true,
            source: "cache",
            channel: "@EASACollegeOfficial",
            videos: youtubeCache.data.slice(0, limit)
        });
    }

    const apiKey = process.env.YOUTUBE_API_KEY;
    const channelHandle = process.env.YOUTUBE_CHANNEL_HANDLE || 'EASACollegeOfficial';
    const channelId = process.env.YOUTUBE_CHANNEL_ID;

    try {
        let uploadsPlaylistId = null;

        if (apiKey) {
            // Step 1: Resolve Channel / Uploads Playlist ID
            if (channelId) {
                if (channelId.startsWith('UC')) {
                    uploadsPlaylistId = 'UU' + channelId.slice(2);
                } else {
                    const chanRes = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${channelId}&key=${apiKey}`);
                    const chanData = await chanRes.json();
                    if (chanData.items && chanData.items.length > 0) {
                        uploadsPlaylistId = chanData.items[0].contentDetails?.relatedPlaylists?.uploads;
                    }
                }
            }

            if (!uploadsPlaylistId) {
                const cleanHandle = channelHandle.replace(/^@/, '');
                const handleRes = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet&forHandle=${cleanHandle}&key=${apiKey}`);
                const handleData = await handleRes.json();
                if (handleData.items && handleData.items.length > 0) {
                    uploadsPlaylistId = handleData.items[0].contentDetails?.relatedPlaylists?.uploads;
                } else {
                    const userRes = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet&forUsername=${cleanHandle}&key=${apiKey}`);
                    const userData = await userRes.json();
                    if (userData.items && userData.items.length > 0) {
                        uploadsPlaylistId = userData.items[0].contentDetails?.relatedPlaylists?.uploads;
                    }
                }
            }

            // Step 2: Fetch playlist items from the uploads playlist
            if (uploadsPlaylistId) {
                const playlistRes = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=24&playlistId=${uploadsPlaylistId}&key=${apiKey}`);
                const playlistData = await playlistRes.json();

                if (playlistData.items && playlistData.items.length > 0) {
                    const formattedVideos = playlistData.items
                        .filter(item => item.snippet?.resourceId?.videoId)
                        .map(item => {
                            const vidId = item.snippet.resourceId.videoId;
                            const thumbs = item.snippet.thumbnails || {};
                            const thumbUrl = thumbs.maxres?.url || thumbs.high?.url || thumbs.medium?.url || `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`;
                            return {
                                id: vidId,
                                title: item.snippet.title || "EASA College Video",
                                thumbnail: thumbUrl,
                                publishedAt: item.snippet.publishedAt || new Date().toISOString(),
                                url: `https://www.youtube.com/watch?v=${vidId}`,
                                description: item.snippet.description || ""
                            };
                        });

                    youtubeCache.data = formattedVideos;
                    youtubeCache.lastFetched = now;

                    return res.json({
                        success: true,
                        source: "youtube_api",
                        channel: "@EASACollegeOfficial",
                        videos: formattedVideos.slice(0, limit)
                    });
                }
            }
        }

        // Graceful DB Fallback if YouTube API credentials aren't accessible or API returns empty
        const dbVideos = await VideoGallery.find().sort({ createdAt: -1 }).limit(limit);
        if (dbVideos && dbVideos.length > 0) {
            const fallbackList = dbVideos.map(v => {
                const ytId = extractYouTubeIdFromUrl(v.url) || v._id;
                return {
                    id: ytId,
                    title: v.title || "EASA College Highlight",
                    thumbnail: v.thumbnail || `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
                    publishedAt: v.createdAt || new Date().toISOString(),
                    url: v.url || `https://www.youtube.com/@EASACollegeOfficial`,
                    description: v.description || ""
                };
            });
            return res.json({
                success: true,
                source: "database_fallback",
                channel: "@EASACollegeOfficial",
                videos: fallbackList
            });
        }

        return res.json({
            success: true,
            source: "channel_direct",
            channel: "@EASACollegeOfficial",
            videos: []
        });

    } catch (err) {
        console.error("YouTube API endpoint error:", err.message);
        if (youtubeCache.data) {
            return res.json({
                success: true,
                source: "stale_cache",
                channel: "@EASACollegeOfficial",
                videos: youtubeCache.data.slice(0, limit)
            });
        }
        return res.json({
            success: false,
            error: "Unable to retrieve videos from YouTube API",
            channel: "@EASACollegeOfficial",
            videos: []
        });
    }
});


// ==================== GRIEVANCE APIs ====================
app.get('/api/grievances', async (req, res) => {
    try {
        const grievances = await Grievance.find().sort({ createdAt: -1 });
        res.json(grievances);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch grievances" });
    }
});

app.post('/api/grievances', async (req, res) => {
    if (!isConnected) return res.status(503).json({ success: false, error: "Database not connected" });
    try {
        const randomNum = Math.floor(100000 + Math.random() * 900000);
        const ticketId = req.body.ticketId || `ECET-GRV-${randomNum}`;

        const grievanceData = {
            ...req.body,
            ticketId
        };

        const grievance = new Grievance(grievanceData);
        await grievance.save();

        // Send Email Notifications asynchronously in the background so user doesn't wait
        (async () => {
            try {
                const adminMail = {
                    to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                    subject: `[${ticketId}] New Grievance Submitted - ${grievance.name}`,
                    html: `
                        <h2>New Grievance Report Received</h2>
                        <p><strong>Ticket ID:</strong> ${ticketId}</p>
                        <p><strong>Name:</strong> ${grievance.name}</p>
                        <p><strong>Email:</strong> ${grievance.email}</p>
                        <p><strong>Phone:</strong> ${grievance.phone || 'N/A'}</p>
                        <p><strong>Type:</strong> ${grievance.type}</p>
                        <p><strong>Category:</strong> ${grievance.category || 'General'}</p>
                        <p><strong>Priority:</strong> ${grievance.priority || 'Normal'}</p>
                        <p><strong>Subject:</strong> ${grievance.subject}</p>
                        <p><strong>Message:</strong></p>
                        <blockquote style="background:#f1f5f9;padding:12px;border-left:4px solid #1B2A6B;">${grievance.message}</blockquote>
                        <hr />
                        <p>This is an automated notification from the EASA College website.</p>
                    `
                };

                const userMail = {
                    to: grievance.email,
                    subject: `Grievance Acknowledged [Ticket: ${ticketId}] - EASA College`,
                    html: `
                        <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width:600px; margin:0 auto; padding:20px; border:1px solid #e2e8f0; border-radius:10px;">
                            <h2 style="color:#1B2A6B;">Grievance Acknowledgement</h2>
                            <p>Dear ${grievance.name},</p>
                            <p>We have received your grievance report regarding <strong>${grievance.subject}</strong>.</p>
                            <div style="background:#f8fafc; padding:15px; border-radius:8px; margin:15px 0;">
                                <p style="margin:5px 0;"><strong>Official Ticket ID:</strong> <span style="font-family:monospace; font-size:1.15rem; color:#1B2A6B; font-weight:bold;">${ticketId}</span></p>
                                <p style="margin:5px 0;"><strong>Category:</strong> ${grievance.category || 'General'}</p>
                                <p style="margin:5px 0;"><strong>Status:</strong> Pending (Resolution SLA: 3–5 Working Days)</p>
                            </div>
                            <p>You can track the live progress of your representation at any time on our website using your Ticket ID.</p>
                            <p>Best regards,<br/><strong>Statutory Grievance Redressal Committee<br/>EASA College of Engineering and Technology</strong></p>
                        </div>
                    `
                };

                await Promise.allSettled([
                    sendEmail(adminMail),
                    sendEmail(userMail)
                ]);
                console.log(`[Grievance] Notification emails processed for ${ticketId}`);
            } catch (mailErr) {
                console.error("[Grievance] Failed to send grievance email notifications:", mailErr.message);
            }
        })();

        // Instantly return 201 with success: true and ticketId
        res.status(201).json({
            success: true,
            ticketId,
            message: "Grievance registered successfully",
            _id: grievance._id,
            grievance
        });
    } catch (err) {
        console.error("Failed to submit grievance:", err);
        res.status(500).json({ success: false, error: "Failed to submit grievance" });
    }
});

// Track Grievances by Ticket ID, Email, Phone, or Roll No
app.get('/api/grievances/track/:query', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const query = (req.params.query || '').trim();
        if (!query) {
            return res.json([]);
        }

        const cleanDigits = query.replace(/\D/g, '');
        const searchConditions = [
            { ticketId: { $regex: new RegExp(`^${query}$`, 'i') } },
            { ticketId: { $regex: new RegExp(query, 'i') } },
            { email: { $regex: new RegExp(`^${query}$`, 'i') } },
            { rollNo: { $regex: new RegExp(`^${query}$`, 'i') } }
        ];

        if (cleanDigits.length >= 7) {
            searchConditions.push({ phone: { $regex: new RegExp(cleanDigits, 'i') } });
        }

        if (mongoose.Types.ObjectId.isValid(query)) {
            searchConditions.push({ _id: query });
        }

        const grievances = await Grievance.find({ $or: searchConditions }).sort({ createdAt: -1 });
        res.json(grievances);
    } catch (err) {
        console.error("Grievance tracking error:", err);
        res.status(500).json({ error: "Failed to track grievance" });
    }
});

app.put('/api/grievances/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const grievance = await Grievance.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(grievance);
    } catch (err) {
        res.status(500).json({ error: "Failed to update grievance status" });
    }
});

app.patch('/api/grievances/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const grievance = await Grievance.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(grievance);
    } catch (err) {
        res.status(500).json({ error: "Failed to update grievance status" });
    }
});

app.delete('/api/grievances/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Grievance.findByIdAndDelete(req.params.id);
        res.json({ message: "Grievance deleted" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete grievance" });
    }
});

// ==================== PAGE HERO ENDPOINTS ====================
app.get('/api/page-heroes', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const heroes = await PageHero.find().sort({ pageKey: 1 });
        res.json(heroes);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch page heroes" });
    }
});

app.get('/api/page-heroes/:key', async (req, res) => {
    if (!isConnected) return res.json({});
    const key = req.params.key;
    try {
        // 1. Check Global PageHero Model
        const hero = await PageHero.findOne({ pageKey: key });
        if (hero) return res.json(hero);

        // 2. Check Singleton Models if key matches
        const singletonMap = {
            'institution': Institution,
            'infrastructure': Infrastructure,
            'sustainability': Sustainability,
            'community-outreach': CommunityOutreach,
            'placement': PlacementPage
        };

        if (singletonMap[key]) {
            const data = await singletonMap[key].findOne();
            if (data) {
                return res.json({
                    pageKey: key,
                    title: data.title,
                    subtitle: data.subtitle,
                    image: data.heroImage
                });
            }
        }

        if (key === 'library') {
            const lib = await LibraryData.findOne();
            if (lib) {
                return res.json({
                    pageKey: 'library',
                    title: 'Central Library',
                    subtitle: 'The Heart of Learning & Research at EASA',
                    image: lib.overview?.image
                });
            }
        }

        // 3. Check Departments
        const dept = await Department.findOne({ slug: key });
        if (dept) {
            return res.json({
                pageKey: key,
                title: dept.name,
                image: dept.heroImage
            });
        }

        res.json({});
    } catch (err) {
        console.error("Error fetching page hero for key:", key, err);
        res.status(500).json({ error: "Failed to fetch page hero" });
    }
});

app.post('/api/page-heroes', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { pageKey, title, subtitle, image } = req.body;
        const hero = await PageHero.findOneAndUpdate(
            { pageKey },
            { title, subtitle, image, updatedAt: Date.now() },
            { new: true, upsert: true }
        );
        res.json(hero);
    } catch (err) {
        res.status(500).json({ error: "Failed to save page hero" });
    }
});

app.patch('/api/page-heroes/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await PageHero.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update page hero" });
    }
});

app.delete('/api/page-heroes/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PageHero.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete" });
    }
});

// ==================== VIRTUAL TOUR APIs ====================
app.get('/api/virtual-tour', (req, res) => getSingleton(VirtualTour, req, res));
app.post('/api/virtual-tour', (req, res) => handleSingleton(VirtualTour, req, res));
app.put('/api/virtual-tour', (req, res) => handleSingleton(VirtualTour, req, res));
app.patch('/api/virtual-tour', (req, res) => handleSingleton(VirtualTour, req, res));

app.get('/api/moments', async (req, res) => {
    try {
        const moments = await Moment.find().sort({ date: -1 });
        res.json(moments);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch moments" });
    }
});

app.post('/api/moments', async (req, res) => {
    try {
        const item = new Moment(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create moment" });
    }
});

app.put('/api/moments/:id', async (req, res) => {
    try {
        const item = await Moment.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update moment" });
    }
});

app.patch('/api/moments/:id', async (req, res) => {
    try {
        const item = await Moment.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update moment" });
    }
});

app.delete('/api/moments/:id', async (req, res) => {
    try {
        await Moment.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete moment" });
    }
});

// --- Advice Routes ---
app.get('/api/advice', async (req, res) => {
    try {
        const advice = await Advice.find();
        res.json(advice);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch advice" });
    }
});

app.post('/api/advice', async (req, res) => {
    try {
        const item = new Advice(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create advice" });
    }
});

app.put('/api/advice/:id', async (req, res) => {
    try {
        const item = await Advice.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update advice" });
    }
});

app.patch('/api/advice/:id', async (req, res) => {
    try {
        const item = await Advice.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update advice" });
    }
});

app.delete('/api/advice/:id', async (req, res) => {
    try {
        await Advice.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete advice" });
    }
});

// ==================== ADMISSIONS ROUTES ====================
app.get('/api/admissions', async (req, res) => {
    try {
        const admissions = await Admission.find().sort({ order: 1 });
        res.json(admissions);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch admissions" });
    }
});

app.post('/api/admissions', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Admission(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create admission item" });
    }
});

app.put('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Admission.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update admission item" });
    }
});

app.patch('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = await Admission.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to update admission item" });
    }
});

app.delete('/api/admissions/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Admission.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete admission item" });
    }
});

// ==================== POPUP ALERT ROUTES ====================
app.get('/api/popup-alert', async (req, res) => {
    try {
        const alert = await PopupAlert.findOne();
        res.json(alert || null);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch popup alert" });
    }
});

app.post('/api/popup-alert', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const alert = await PopupAlert.findOneAndUpdate({}, req.body, { new: true, upsert: true });
        res.json(alert);
    } catch (err) {
        res.status(500).json({ error: "Failed to save popup alert" });
    }
});

app.patch('/api/popup-alert', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const alert = await PopupAlert.findOneAndUpdate({}, { $set: req.body }, { new: true, upsert: true });
        res.json(alert);
    } catch (err) {
        res.status(500).json({ error: "Failed to update popup alert" });
    }
});

// ==================== FACULTY RESEARCH ROUTES ====================
app.get('/api/faculty-research', async (req, res) => {
    try {
        const { facultyResearchData } = require('./data');
        res.json(facultyResearchData || []);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch faculty research data" });
    }
});

app.get('/api/faculty-publications', async (req, res) => {
    try {
        const { facultyPublicationsData } = require('./data');
        res.json(facultyPublicationsData || []);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch faculty publications data" });
    }
});

app.get('/api/faculty-phd', async (req, res) => {
    try {
        const { facultyPhdData } = require('./data');
        res.json(facultyPhdData || []);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch faculty PhD research program data" });
    }
});

app.get('/api/faculty-patents', async (req, res) => {
    try {
        const { facultyPatentsData } = require('./data');
        res.json(facultyPatentsData || []);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch faculty patents data" });
    }
});

app.get('/api/department-research-overview', async (req, res) => {
    try {
        const { departmentResearchData } = require('./data');
        res.json(departmentResearchData || []);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch department research overview data" });
    }
});

// ==================== COUNSELING & GUIDANCE ENDPOINTS ====================
app.post('/api/counseling', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new Counseling(req.body);
        await item.save();

        // Email Notification
        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New Career Counseling Request - ${req.body.name}`,
                html: `
                    <h2>New Career Counseling Request Received</h2>
                    <p><strong>Student Name:</strong> ${req.body.name}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Phone:</strong> ${req.body.phone}</p>
                    <p><strong>Department:</strong> ${req.body.department}</p>
                    <p><strong>Year of Study:</strong> ${req.body.year || '2nd Year'}</p>
                    <p><strong>Primary Interest / Track:</strong> ${req.body.primaryInterest || req.body.targetTrack || 'Corporate Placements'}</p>
                    <p><strong>Target Country:</strong> ${req.body.targetCountry || 'N/A'}</p>
                    <p><strong>Message / Notes:</strong> ${req.body.message || 'No specific notes'}</p>
                    <hr />
                    <p>Automated notification from EASA College ASCEND / Higher Education Portal.</p>
                `
            };
            await sendEmail(adminMail);
        } catch (mailErr) {
            console.error("Counseling email error:", mailErr.message);
        }

        res.status(201).json({ success: true, message: "Counseling request booked successfully", data: item });
    } catch (err) {
        console.error("Counseling Error:", err);
        res.status(500).json({ error: "Failed to submit counseling request" });
    }
});

app.get('/api/counseling', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await Counseling.find().sort({ submittedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch counseling requests" });
    }
});

app.put('/api/counseling/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updated = await Counseling.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: "Failed to update counseling request" });
    }
});

app.delete('/api/counseling/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await Counseling.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete counseling request" });
    }
});

// ==================== STARTUP PITCH (EDC / INCUBATION) ENDPOINTS ====================
app.post('/api/startup-pitches', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new StartupPitch(req.body);
        await item.save();

        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New Startup Pitch Submission - ${req.body.startupName} (${req.body.founderName})`,
                html: `
                    <h2>New Startup Pitch Received (EDC Cell)</h2>
                    <p><strong>Startup / Venture Name:</strong> ${req.body.startupName}</p>
                    <p><strong>Founder Name:</strong> ${req.body.founderName}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Phone:</strong> ${req.body.phone}</p>
                    <p><strong>Department & Year:</strong> ${req.body.department} - ${req.body.year}</p>
                    <p><strong>Sector:</strong> ${req.body.sector}</p>
                    <p><strong>Current Stage:</strong> ${req.body.currentStage}</p>
                    <p><strong>Idea Summary:</strong></p>
                    <blockquote style="background: #f4f4f4; padding: 10px; border-left: 3px solid #f59e0b;">${req.body.ideaSummary}</blockquote>
                `
            };
            await sendEmail(adminMail);
        } catch (mailErr) {
            console.error("Pitch email error:", mailErr.message);
        }

        res.status(201).json({ success: true, message: "Startup pitch proposal submitted successfully", data: item });
    } catch (err) {
        console.error("Startup Pitch Error:", err);
        res.status(500).json({ error: "Failed to submit startup pitch" });
    }
});

app.get('/api/startup-pitches', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await StartupPitch.find().sort({ submittedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch startup pitches" });
    }
});

app.put('/api/startup-pitches/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updated = await StartupPitch.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: "Failed to update startup pitch" });
    }
});

app.delete('/api/startup-pitches/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await StartupPitch.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete startup pitch" });
    }
});

// ==================== PAC / CURRICULUM FEEDBACK ENDPOINTS ====================
app.post('/api/pac-feedback', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new PacFeedback(req.body);
        await item.save();

        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New PAC Curriculum Recommendation - ${req.body.department}`,
                html: `
                    <h2>New Program Advisory Committee Feedback</h2>
                    <p><strong>Name:</strong> ${req.body.name}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Role:</strong> ${req.body.role}</p>
                    <p><strong>Department:</strong> ${req.body.department}</p>
                    <p><strong>Suggestion Type:</strong> ${req.body.suggestionType}</p>
                    <p><strong>Message / Recommendation:</strong></p>
                    <blockquote style="background: #f4f4f4; padding: 10px; border-left: 3px solid #2563eb;">${req.body.message}</blockquote>
                `
            };
            await sendEmail(adminMail);
        } catch (mailErr) {
            console.error("PAC email error:", mailErr.message);
        }

        res.status(201).json({ success: true, message: "PAC feedback submitted successfully", data: item });
    } catch (err) {
        console.error("PAC Feedback Error:", err);
        res.status(500).json({ error: "Failed to submit PAC feedback" });
    }
});

app.get('/api/pac-feedback', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await PacFeedback.find().sort({ submittedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch PAC feedback" });
    }
});

app.put('/api/pac-feedback/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updated = await PacFeedback.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: "Failed to update PAC feedback" });
    }
});

app.delete('/api/pac-feedback/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PacFeedback.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete PAC feedback" });
    }
});

// ==================== SDG & PARTNER CONNECT ENDPOINTS ====================
app.post('/api/partner-connect', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new PartnerConnect(req.body);
        await item.save();

        try {
            const adminMail = {
                to: process.env.SMTP_TO || 'enquiry@ecetonline.com',
                subject: `New SDG / CSR Collaboration Proposal - ${req.body.orgName}`,
                html: `
                    <h2>New SDG Collaboration Proposal</h2>
                    <p><strong>Organization / Foundation:</strong> ${req.body.orgName}</p>
                    <p><strong>Contact Person:</strong> ${req.body.contactPerson}</p>
                    <p><strong>Email:</strong> ${req.body.email}</p>
                    <p><strong>Phone:</strong> ${req.body.phone}</p>
                    <p><strong>Target SDG:</strong> ${req.body.targetSdg}</p>
                    <p><strong>Proposal Details:</strong></p>
                    <blockquote style="background: #f4f4f4; padding: 10px; border-left: 3px solid #10b981;">${req.body.proposalDetails}</blockquote>
                `
            };
            await sendEmail(adminMail);
        } catch (mailErr) {
            console.error("Partner connect email error:", mailErr.message);
        }

        res.status(201).json({ success: true, message: "Partnership proposal submitted successfully", data: item });
    } catch (err) {
        console.error("Partner Connect Error:", err);
        res.status(500).json({ error: "Failed to submit partnership proposal" });
    }
});

app.get('/api/partner-connect', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await PartnerConnect.find().sort({ submittedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch partner connects" });
    }
});

app.put('/api/partner-connect/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const updated = await PartnerConnect.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updated);
    } catch (err) {
        res.status(500).json({ error: "Failed to update partner connect" });
    }
});

app.delete('/api/partner-connect/:id', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        await PartnerConnect.findByIdAndDelete(req.params.id);
        res.json({ message: "Deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: "Failed to delete partner connect" });
    }
});

// ==================== SDG GOALS & IMAGES ENDPOINTS ====================
app.get(['/api/sdgs', '/api/sdg-images'], async (req, res) => {
    try {
        const { category } = req.query;
        if (!isConnected) {
            let filtered = sdgsData;
            if (category) filtered = filtered.filter(item => item.category === category);
            return res.json(filtered);
        }

        const query = {};
        if (category) {
            query.category = category;
        }

        let items = await SdgItem.find(query).sort({ order: 1, createdAt: 1 });
        // Fallback to initial sdgsData if database collection is empty
        if (!items || items.length === 0) {
            let filtered = sdgsData;
            if (category) filtered = filtered.filter(item => item.category === category);
            return res.json(filtered);
        }
        res.json(items);
    } catch (err) {
        console.error("Error fetching SDGs:", err);
        const { category } = req.query;
        let filtered = sdgsData;
        if (category) filtered = filtered.filter(item => item.category === category);
        res.json(filtered);
    }
});

app.get(['/api/sdgs/:id', '/api/sdg-images/:id'], async (req, res) => {
    try {
        if (!isConnected) {
            const found = sdgsData.find(s => s._id === req.params.id || s.goalNumber === req.params.id || s.order === Number(req.params.id));
            if (found) return res.json(found);
            return res.status(404).json({ error: "SDG item not found" });
        }
        const item = await SdgItem.findById(req.params.id);
        if (!item) return res.status(404).json({ error: "SDG item not found" });
        res.json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch SDG item" });
    }
});

app.post(['/api/sdgs', '/api/sdg-images'], async (req, res) => {
    try {
        if (!isConnected) return res.status(503).json({ error: "Database not connected" });
        const item = new SdgItem(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        console.error("Error creating SDG item:", err);
        res.status(500).json({ error: "Failed to create SDG item: " + err.message });
    }
});

app.put(['/api/sdgs/:id', '/api/sdg-images/:id'], async (req, res) => {
    try {
        if (!isConnected) return res.status(503).json({ error: "Database not connected" });
        const item = await SdgItem.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!item) return res.status(404).json({ error: "SDG item not found" });
        res.json(item);
    } catch (err) {
        console.error("Error updating SDG item:", err);
        res.status(500).json({ error: "Failed to update SDG item: " + err.message });
    }
});

app.patch(['/api/sdgs/:id', '/api/sdg-images/:id'], async (req, res) => {
    try {
        if (!isConnected) return res.status(503).json({ error: "Database not connected" });
        const item = await SdgItem.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true });
        if (!item) return res.status(404).json({ error: "SDG item not found" });
        res.json(item);
    } catch (err) {
        console.error("Error updating SDG item:", err);
        res.status(500).json({ error: "Failed to update SDG item: " + err.message });
    }
});

app.delete(['/api/sdgs/:id', '/api/sdg-images/:id'], async (req, res) => {
    try {
        if (!isConnected) return res.status(503).json({ error: "Database not connected" });
        await SdgItem.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "SDG item deleted successfully" });
    } catch (err) {
        console.error("Error deleting SDG item:", err);
        res.status(500).json({ error: "Failed to delete SDG item" });
    }
});

// ==================== NEWSLETTER SUBSCRIBERS ENDPOINTS ====================
app.post('/api/newsletter', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email is required" });

        const existing = await NewsletterSubscriber.findOne({ email: email.toLowerCase() });
        if (existing) {
            return res.json({ success: true, message: "Already subscribed!" });
        }

        const item = new NewsletterSubscriber({ email: email.toLowerCase() });
        await item.save();
        res.status(201).json({ success: true, message: "Subscribed successfully!" });
    } catch (err) {
        console.error("Newsletter Error:", err);
        res.status(500).json({ error: "Failed to subscribe" });
    }
});

app.get('/api/newsletter', async (req, res) => {
    if (!isConnected) return res.json([]);
    try {
        const items = await NewsletterSubscriber.find().sort({ subscribedAt: -1 });
        res.json(items);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch newsletter subscribers" });
    }
});

// ==================== INSTAGRAM LIVE FEED & META SYNC ENDPOINTS ====================
async function syncInstagramMedia() {
    const accessToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const accountId = process.env.INSTAGRAM_ACCOUNT_ID;

    if (!accessToken || !accountId) {
        return { success: false, message: "INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_ACCOUNT_ID is not configured in .env" };
    }

    try {
        const fetch = (...args) => import('node-fetch').then(({default: f}) => f(...args));
        const url = `https://graph.facebook.com/v19.0/${accountId}/media?fields=id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,like_count,comments_count&limit=25&access_token=${accessToken}`;
        
        const response = await fetch(url);
        const data = await response.json();

        if (data.error) {
            console.error("Meta Graph API Error:", data.error);
            return { success: false, error: data.error.message };
        }

        if (Array.isArray(data.data)) {
            for (const item of data.data) {
                // Extract shortcode from permalink (e.g. instagram.com/p/SHORTCODE/ or /reel/SHORTCODE/)
                let shortcode = '';
                if (item.permalink) {
                    const match = item.permalink.match(/\/(?:p|reel)\/([A-Za-z0-9_-]+)/);
                    if (match && match[1]) shortcode = match[1];
                }

                const isReel = item.media_type === 'VIDEO' || (item.permalink && item.permalink.includes('/reel/'));
                
                await InstagramMedia.findOneAndUpdate(
                    { mediaId: item.id },
                    {
                        mediaId: item.id,
                        shortcode: shortcode || item.id,
                        mediaType: isReel ? 'REEL' : (item.media_type || 'IMAGE'),
                        mediaUrl: item.media_url || item.thumbnail_url,
                        thumbnailUrl: item.thumbnail_url || item.media_url,
                        permalink: item.permalink,
                        caption: item.caption || '',
                        likes: item.like_count ? `${item.like_count.toLocaleString()}` : '1.2K',
                        comments: item.comments_count ? `${item.comments_count.toLocaleString()}` : '85',
                        timestamp: item.timestamp ? new Date(item.timestamp) : new Date(),
                        isReel: isReel,
                        isActive: true
                    },
                    { upsert: true, new: true }
                );
            }
        }
        return { success: true, count: data.data ? data.data.length : 0 };
    } catch (err) {
        console.error("Instagram sync error:", err);
        return { success: false, error: err.message };
    }
}

// Instagram feed auto-sync disabled

app.get('/api/instagram/feed', async (req, res) => {
    if (!isConnected) return res.json({ posts: [], reels: [] });
    try {
        const posts = await InstagramMedia.find({ isActive: true, isReel: false }).sort({ timestamp: -1 }).limit(12);
        const reels = await InstagramMedia.find({ isActive: true, isReel: true }).sort({ timestamp: -1 }).limit(12);
        res.json({ posts, reels });
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch Instagram feed" });
    }
});

app.post('/api/instagram/sync', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    const result = await syncInstagramMedia();
    res.json(result);
});

app.post('/api/instagram/item', async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: "Database not connected" });
    try {
        const item = new InstagramMedia(req.body);
        await item.save();
        res.status(201).json(item);
    } catch (err) {
        res.status(500).json({ error: "Failed to create Instagram item" });
    }
});

// ==================== CLUBS & CELLS MANAGEMENT ENDPOINTS ====================
const slugifyClubCell = (val = '') => String(val || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;

const normalizeClubCellImages = (rawImages) => {
    let arr = [];
    if (Array.isArray(rawImages)) arr = rawImages;
    else if (typeof rawImages === 'string' && rawImages.trim()) {
        try {
            const parsed = JSON.parse(rawImages);
            arr = Array.isArray(parsed) ? parsed : rawImages.split(/[\n,]/);
        } catch {
            arr = rawImages.split(/[\n,]/);
        }
    }
    return arr
        .map(img => (typeof img === 'string' ? img.trim() : String(img?.src || img?.url || img?.image || '').trim()))
        .filter(Boolean);
};

const normalizeClubCellPayload = (body = {}) => {
    const data = { ...(body || {}) };
    delete data._id;
    delete data.__v;

    if (data.name && !data.slug) {
        data.slug = slugifyClubCell(data.name);
    } else if (data.slug) {
        data.slug = slugifyClubCell(data.slug);
    }

    if (data.category !== undefined) {
        data.category = String(data.category).toLowerCase() === 'cell' ? 'Cell' : 'Club';
    }

    if (data.logos !== undefined) {
        data.logos = normalizeClubCellImages(data.logos);
    }

    if (data.activities !== undefined) {
        if (typeof data.activities === 'string') {
            data.activities = data.activities.split('\n').map(s => s.trim()).filter(Boolean);
        } else if (Array.isArray(data.activities)) {
            data.activities = data.activities.map(s => String(s || '').trim()).filter(Boolean);
        }
    }

    if (Array.isArray(data.events)) {
        data.events = data.events
            .filter(ev => ev && typeof ev === 'object')
            .map(ev => ({
                ...(ev._id ? { _id: ev._id } : {}),
                date: String(ev.date || '').trim(),
                title: String(ev.title || ev.eventName || ev.name || '').trim(),
                description: String(ev.description || ev.desc || '').trim(),
                images: normalizeClubCellImages(ev.images || ev.photos || ev.image)
            }))
            .filter(ev => ev.title);
    }

    return data;
};

const ensureClubCellsSeeded = async () => {
    if (!isConnected) return;
    const count = await ClubCell.countDocuments();
    if (count === 0) {
        await ClubCell.insertMany(DEFAULT_CLUBS_CELLS_SEED, { ordered: false }).catch(() => {});
    }
};

const findClubCellBySlugOrId = async (slugOrId) => {
    const clean = String(slugOrId || '').trim();
    if (!clean) return null;
    if (mongoose.Types.ObjectId.isValid(clean)) {
        const byId = await ClubCell.findById(clean);
        if (byId) return byId;
    }
    const lower = clean.toLowerCase();
    return await ClubCell.findOne({
        $or: [
            { slug: lower },
            { name: new RegExp(`^${escapeRegex(clean)}$`, 'i') }
        ]
    });
};

app.get('/api/clubs-cells', async (req, res) => {
    try {
        const { category, slug } = req.query;
        if (!isConnected) {
            let list = [...DEFAULT_CLUBS_CELLS_SEED];
            if (category) list = list.filter(i => i.category.toLowerCase() === String(category).toLowerCase());
            if (slug) list = list.filter(i => i.slug === String(slug).toLowerCase());
            return res.json(list);
        }

        await ensureClubCellsSeeded();
        const query = {};
        if (category) {
            query.category = String(category).toLowerCase() === 'cell' ? 'Cell' : 'Club';
        }
        if (slug) {
            query.slug = String(slug).trim().toLowerCase();
        }
        const items = await ClubCell.find(query).sort({ order: 1, createdAt: 1 }).lean();
        res.json(items);
    } catch (err) {
        console.error('Error fetching clubs-cells:', err);
        res.status(500).json({ error: 'Failed to fetch clubs and cells' });
    }
});

app.get('/api/clubs-cells/:slugOrId', async (req, res) => {
    try {
        if (!isConnected) {
            const match = DEFAULT_CLUBS_CELLS_SEED.find(i => i.slug === String(req.params.slugOrId || '').toLowerCase());
            return match ? res.json(match) : res.status(404).json({ error: 'Club/Cell not found' });
        }
        await ensureClubCellsSeeded();
        const item = await findClubCellBySlugOrId(req.params.slugOrId);
        if (!item) return res.status(404).json({ error: 'Club/Cell not found' });
        res.json(item);
    } catch (err) {
        console.error('Error fetching club/cell:', err);
        res.status(500).json({ error: 'Failed to fetch club or cell' });
    }
});

app.post('/api/clubs-cells', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const payload = normalizeClubCellPayload(req.body);
        if (!payload.name) return res.status(400).json({ error: 'Name is required' });
        const existing = await ClubCell.findOne({ slug: payload.slug });
        if (existing) {
            payload.slug = `${payload.slug}-${Date.now().toString().slice(-4)}`;
        }
        const item = new ClubCell(payload);
        await item.save();
        clearCache('clubs-cells');
        res.status(201).json(item);
    } catch (err) {
        console.error('Error creating club/cell:', err);
        res.status(500).json({ error: 'Failed to create club/cell', details: err.message });
    }
});

app.put('/api/clubs-cells/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const payload = normalizeClubCellPayload(req.body);
        const existing = await findClubCellBySlugOrId(req.params.id);
        let item = null;
        if (existing) {
            item = await ClubCell.findByIdAndUpdate(existing._id, { $set: payload }, { new: true });
        } else {
            item = new ClubCell(payload);
            await item.save();
        }
        clearCache('clubs-cells');
        res.json(item);
    } catch (err) {
        console.error('Error updating club/cell:', err);
        res.status(500).json({ error: 'Failed to update club/cell', details: err.message });
    }
});

app.patch('/api/clubs-cells/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const payload = normalizeClubCellPayload(req.body);
        const existing = await findClubCellBySlugOrId(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Club/Cell not found' });
        const item = await ClubCell.findByIdAndUpdate(existing._id, { $set: payload }, { new: true });
        clearCache('clubs-cells');
        res.json(item);
    } catch (err) {
        console.error('Error patching club/cell:', err);
        res.status(500).json({ error: 'Failed to update club/cell', details: err.message });
    }
});

app.delete('/api/clubs-cells/:id', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const existing = await findClubCellBySlugOrId(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Club/Cell not found' });
        await ClubCell.findByIdAndDelete(existing._id);
        clearCache('clubs-cells');
        res.json({ message: 'Deleted successfully' });
    } catch (err) {
        console.error('Error deleting club/cell:', err);
        res.status(500).json({ error: 'Failed to delete club/cell' });
    }
});

app.post('/api/clubs-cells/:slugOrId/events', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        await ensureClubCellsSeeded();
        let clubDoc = await findClubCellBySlugOrId(req.params.slugOrId);
        if (!clubDoc) {
            const lower = String(req.params.slugOrId || '').trim().toLowerCase();
            const seedMatch = DEFAULT_CLUBS_CELLS_SEED.find(d => d.slug === lower || d.name.toLowerCase() === lower);
            if (!seedMatch) return res.status(404).json({ error: 'Club/Cell not found' });
            clubDoc = new ClubCell(seedMatch);
        }

        const title = String(req.body?.title || req.body?.eventName || req.body?.name || '').trim();
        if (!title) return res.status(400).json({ error: 'Event title is required' });

        const eventObj = {
            date: String(req.body?.date || '').trim(),
            title,
            description: String(req.body?.description || req.body?.desc || '').trim(),
            images: normalizeClubCellImages(req.body?.images || req.body?.photos || req.body?.image)
        };

        if (!Array.isArray(clubDoc.events)) clubDoc.events = [];
        clubDoc.events.push(eventObj);
        await clubDoc.save();
        clearCache('clubs-cells');
        res.status(201).json(clubDoc);
    } catch (err) {
        console.error('Error adding club/cell event:', err);
        res.status(500).json({ error: 'Failed to add club/cell event', details: err.message });
    }
});

app.put('/api/clubs-cells/:slugOrId/events/:eventId', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const clubDoc = await findClubCellBySlugOrId(req.params.slugOrId);
        if (!clubDoc || !Array.isArray(clubDoc.events)) {
            return res.status(404).json({ error: 'Club/Cell or event not found' });
        }
        const idx = clubDoc.events.findIndex((ev, i) => String(ev?._id || i) === String(req.params.eventId));
        if (idx < 0) return res.status(404).json({ error: 'Event not found' });

        const title = String(req.body?.title || req.body?.eventName || clubDoc.events[idx].title || '').trim();
        if (!title) return res.status(400).json({ error: 'Event title is required' });

        clubDoc.events[idx] = {
            ...(clubDoc.events[idx]?._id ? { _id: clubDoc.events[idx]._id } : {}),
            date: String(req.body?.date !== undefined ? req.body.date : clubDoc.events[idx].date || '').trim(),
            title,
            description: String(req.body?.description !== undefined ? req.body.description : clubDoc.events[idx].description || '').trim(),
            images: req.body?.images !== undefined || req.body?.photos !== undefined || req.body?.image !== undefined
                ? normalizeClubCellImages(req.body?.images || req.body?.photos || req.body?.image)
                : (clubDoc.events[idx].images || [])
        };
        await clubDoc.save();
        clearCache('clubs-cells');
        res.json(clubDoc);
    } catch (err) {
        console.error('Error updating club/cell event:', err);
        res.status(500).json({ error: 'Failed to update club/cell event', details: err.message });
    }
});

app.delete('/api/clubs-cells/:slugOrId/events/:eventId', verifyToken, async (req, res) => {
    if (!isConnected) return res.status(503).json({ error: 'Database not connected' });
    try {
        const clubDoc = await findClubCellBySlugOrId(req.params.slugOrId);
        if (!clubDoc || !Array.isArray(clubDoc.events)) {
            return res.status(404).json({ error: 'Club/Cell not found' });
        }
        const before = clubDoc.events.length;
        clubDoc.events = clubDoc.events.filter((ev, i) => String(ev?._id || i) !== String(req.params.eventId));
        if (clubDoc.events.length === before) {
            return res.status(404).json({ error: 'Event not found' });
        }
        await clubDoc.save();
        clearCache('clubs-cells');
        res.json(clubDoc);
    } catch (err) {
        console.error('Error deleting club/cell event:', err);
        res.status(500).json({ error: 'Failed to delete club/cell event' });
    }
});



// Serve frontend build if present
const distPath = path.join(__dirname, '../dist');
if (fs.existsSync(distPath)) {
    app.use(express.static(distPath, {
        setHeaders: (res, filePath) => {
            setSecurityHeaders(res);
            if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            } else {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
        }
    }));

    app.use((req, res, next) => {
        if (req.method !== 'GET') {
            return next();
        }
        if (
            req.path === '/health' ||
            req.path.startsWith('/health/') ||
            req.path === '/docs' ||
            req.path.startsWith('/docs/') ||
            req.path === '/api-docs' ||
            req.path.startsWith('/api/') ||
            req.path.startsWith('/images/')
        ) {
            return next();
        }
        setSecurityHeaders(res);
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.sendFile(path.join(distPath, 'index.html'));
    });
}

// 404 Handler for missing files, docs, images, or unhandled API routes
app.use((req, res) => {
    setSecurityHeaders(res);
    console.warn(`🚨 [404 Missing Resource / File]: ${req.method} ${req.originalUrl} (Referer: ${req.get('referer') || 'Direct'}, IP: ${req.ip})`);
    res.status(404).json({ success: false, error: "Resource Not Found" });
});

// Final Error Handler (Must be last)
app.use((err, req, res, next) => {
    setSecurityHeaders(res);
    console.error(`🚨 [Server Error] ${req.method} ${req.originalUrl}:`, err.stack || err.message || err);
    res.status(err.status || 500).json({
        success: false,
        error: "Internal Server Error"
    });
});

module.exports = app;
