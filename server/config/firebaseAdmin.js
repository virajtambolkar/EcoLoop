const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

let isAdminInitialized = false;
let db = null;

function initFirebaseAdmin() {
  if (admin.apps.length > 0) {
    isAdminInitialized = true;
    db = admin.firestore();
    return { admin, db, isAdminInitialized };
  }

  try {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (serviceAccountJson && serviceAccountJson.trim().startsWith('{')) {
      const parsed = JSON.parse(serviceAccountJson);
      if (typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      admin.initializeApp({
        credential: admin.credential.cert(parsed),
      });
      isAdminInitialized = true;
      db = admin.firestore();
      console.log('[Firebase Admin] Initialized using FIREBASE_SERVICE_ACCOUNT_JSON.');
      return { admin, db, isAdminInitialized };
    }

    const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    if (serviceAccountPath) {
      const cwdPath = path.resolve(process.cwd(), serviceAccountPath);
      const serverRootPath = path.resolve(__dirname, '..', serviceAccountPath);
      const resolvedPath = fs.existsSync(cwdPath) ? cwdPath : serverRootPath;
      if (fs.existsSync(resolvedPath)) {
        const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
        });
        isAdminInitialized = true;
        db = admin.firestore();
        console.log('[Firebase Admin] Initialized using service account file.');
        return { admin, db, isAdminInitialized };
      }
    }

    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY
      ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      : undefined;

    if (projectId && clientEmail && privateKey) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
      isAdminInitialized = true;
      db = admin.firestore();
      console.log('[Firebase Admin] Initialized using environment credentials.');
      return { admin, db, isAdminInitialized };
    }

    console.warn(
      '[Firebase Admin] Credentials not configured yet. Server will run without Admin Firestore access until .env is configured.'
    );
  } catch (error) {
    console.error('[Firebase Admin] Initialization error:', error.message);
  }

  return { admin, db, isAdminInitialized };
}

module.exports = initFirebaseAdmin();
