# Google Drive Backup Setup Guide

MentalKasten uses client-side **Google Identity Services (GIS)** OAuth 2.0 and the **Google Drive REST API v3** with the non-sensitive `drive.file` scope. No backend server is required, and access tokens stay in memory only.

Follow these steps to create your own Google Cloud OAuth Client ID for self-hosting or local development.

## 1. Create a Google Cloud Project
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (for example, `MentalKasten`).
3. Navigate to **APIs & Services > Library**.
4. Search for **Google Drive API** and click **Enable**.

## 2. Configure the OAuth Consent Screen
1. Go to **APIs & Services > OAuth consent screen** (or **Google Auth Platform > Audience / Branding**).
2. Choose **External** as the user type and fill in the required app name and contact emails.
3. Under **Data Access / Scopes**, add the non-sensitive scope:
   - `https://www.googleapis.com/auth/drive.file`
   *(Allows MentalKasten to access only the folders and files it creates.)*
4. While the app is in **Testing** mode, go to **Audience > Test users** and add your Gmail address (up to 100 accounts). Without this, sign-in will fail with `Error 403: access_denied`.

## 3. Create an OAuth 2.0 Client ID
1. Go to **APIs & Services > Credentials > Create Credentials > OAuth client ID**.
2. Set **Application type** to **Web application**.
3. Leave **Use this client for an AI-powered agent** unchecked.
4. Under **Authorized JavaScript origins**, add:
   - Your local dev origin (e.g., `http://localhost:3001` or `http://localhost:3000`).
   - Your production origin if using a custom domain (note that `github.io` may be rejected in certain domain fields depending on validator rules).
5. Leave **Authorized redirect URIs** **blank** (the client-side GIS popup flow does not use server redirects).
6. Click **Create** and copy the generated **Client ID** (`*.apps.googleusercontent.com`).

## 4. Configure Local Environment
1. Confirm `.env` is ignored by `.gitignore` (`.env*` is already configured).
2. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Set your Client ID in `.env`:
   ```env
   VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   ```
4. Restart the Vite dev server (`npm run dev`) so it picks up the new environment variable.

## 5. Quick Troubleshooting
- **`Error 403: access_denied`**: Add the signing-in Google account under **Test users** in the OAuth consent screen (or publish the app).
- ***"Reconnect Google Drive to resume auto-save"***: Normal after a page refresh because the short-lived OAuth token is intentionally stored in memory only (never in `localStorage`). Click **Backup Now**, **Restore**, or toggle **Auto-save** to reconnect.
- **Changes to `.env` not picked up**: Restart the Vite dev server (`npm run dev`). Vite reads `.env` values at startup.
