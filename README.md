# EcoLoop — Circular E-Waste Collection, Refurbishment & Reuse Portal

A full-stack web application connecting **E-Waste Donors**, **Admin-Verified Refurbishment NGOs**, and **Reuse Customers**, powered by React, Tailwind CSS, Firebase, Express.js, and Google Gemini AI.

---

## Architecture & Tech Stack

- **Frontend (`client/`):** React.js (Vite), Tailwind CSS, React Router DOM, Lucide React, Axios, Firebase Web SDK (Auth, Cloud Firestore, Storage).
- **Backend (`server/`):** Node.js, Express.js, CORS, dotenv, `@google/generative-ai`, `firebase-admin`.
- **AI Assistant:** Floating cross-portal `EcoAssistant` widget connected to `POST /api/ai/chat`, tailoring guidance dynamically by user role (`donor`, `ngo`, `customer`, `admin`, `guest`).

---

## Project Structure

```text
EcoLoop/
├── client/
│   ├── .env.example
│   ├── src/
│   │   ├── components/
│   │   │   ├── chatbot/EcoAssistant.jsx
│   │   │   └── common/ (Navbar, Footer, ProtectedRoute, StatusBadge)
│   │   ├── context/AuthContext.jsx
│   │   ├── firebase/ (config.js, firestoreHelpers.js)
│   │   └── pages/
│   │       ├── public/ (Home, Marketplace, Login, Register)
│   │       ├── donor/ (DonorDashboard, DonateDevice, MyDonations)
│   │       ├── ngo/ (NgoDashboard, PickupRequests, RefurbishTracker)
│   │       ├── customer/ (ItemDetails, CustomerOrders)
│   │       └── admin/ (AdminDashboard, VerifyNgos, AllTransactions)
└── server/
    ├── .env.example
    ├── config/firebaseAdmin.js
    ├── routes/aiRoutes.js
    └── server.js
```

---

## Setup Instructions

### 1. Firebase Console Setup
1. Create a project in [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication** -> **Email/Password** provider.
3. Create a **Cloud Firestore** database (start in Test mode for local development, then tighten rules).
4. Enable **Firebase Storage** (for donor device photo uploads).
5. Register a Web App in Project Settings to copy your `VITE_FIREBASE_*` config values.
6. *(Optional for Backend Admin)* Generate a Service Account key JSON from **Project Settings -> Service Accounts** and save it as `server/serviceAccountKey.json`.

### 2. Configure Environment Variables

**Backend (`server/.env`):**
Copy `server/.env.example` to `server/.env` and fill in:
```env
PORT=5000
CLIENT_URL=http://localhost:5173
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
FIREBASE_SERVICE_ACCOUNT_PATH=./serviceAccountKey.json
```

**Frontend (`client/.env`):**
Copy `client/.env.example` to `client/.env` and fill in:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_API_BASE_URL=http://localhost:5000
```

### 3. Install & Run

**Start the Backend Server:**
```bash
cd server
npm install
npm run dev
```

**Start the Frontend Client:**
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Creating an Admin Account for Demo

Public registration supports `donor`, `ngo`, and `customer`. To promote an account to `admin` for the **NGO Verification Gate** demo:
1. Register a normal user account in `/register`.
2. Open **Firebase Console -> Firestore Database -> `users` collection**.
3. Locate the user document and change `role` from `"donor"` (or `"customer"`) to `"admin"`.
4. Log in with that account to access `/admin`, `/admin/verify-ngos`, and `/admin/transactions`.
