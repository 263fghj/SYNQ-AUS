# Building Android `.apk` and Windows `.exe` via GitHub

This repository is pre-configured with a GitHub Actions workflow (`.github/workflows/build-release.yml`) that builds both installers automatically—no local Android Studio or Windows SDK required.

## 1. Set your cross-network relay URL (Recommended)

In your GitHub repository:

1. Go to **Settings → Secrets and variables → Actions → Variables**
2. Click **New repository variable**
3. Name: `VITE_WS_URL`
4. Value: your hosted Synq server WebSocket URL (for example: `wss://your-app-domain/ws`)

This ensures the packaged **Android APK** and **Windows EXE** can automatically sync across different Wi-Fi networks, Ethernet, and mobile hotspots.

## 2. Build & Download `.apk` and `.exe`

- **Automatic on push:** Every push to `main` builds both files. Open the **Actions** tab, click the latest run, and download `synq-workspace-android-apk` and `synq-workspace-windows-exe` under **Artifacts**.
- **Manual run:** Open **Actions → Build Android APK & Windows EXE → Run workflow**.
- **GitHub Release:** Tag and push a version to attach both files directly to a release page:
  ```bash
  git tag v2.1.0
  git push --tags
  ```

## Outputs

- Android: `synq-workspace-android.apk` (with camera permissions configured for QR scanning)
- Windows: `Synq-Workspace-2.1.0-x64.exe` (NSIS installer & portable executable)
