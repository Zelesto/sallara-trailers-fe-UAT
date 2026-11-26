# Trailer Fleet Management Frontend

This is the frontend for the trailer fleet management system.

## Local development

- Install dependencies: `npm install`
- Run the app: `npm run dev`
- Build for production: `npm run build`

## Deployment notes

- The app is configured to talk to the Render backend service by default.
- Override the API target with `VITE_API_BASE_URL` for local or staging environments.
- The login screen and sidebar share a build version generated from the package version, build date, and Git commit. The build identifier and date update with each deployed commit; maintain the semantic version in `package.json`.
