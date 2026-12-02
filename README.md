# PENDULUM ESCAPE — G0401

A 2D dark-fantasy sci-fi physics platformer built with **React**, **TypeScript**, **Vite**, **Phaser 3**, and **Matter.js**. Swing across ancient subterranean chasms using realistic pendulum momentum, dodge crimson forge hazards, collect energy cores, and escape through the dimensional portal.

---

## Quick Start (Run Locally)

Make sure you have [Node.js](https://nodejs.org/) (v18 or newer) installed, then run:

```bash
npm install
npm run dev
```

Open your browser to `http://localhost:3000`.

To create a production build:

```bash
npm run build
```

---

## Controls

### Desktop
- **A / D** or **Left / Right Arrow**: Move left / right (also pumps momentum while swinging)
- **Space / W / Up Arrow**: Jump (and mid-air hop-release while swinging)
- **E**: Grab nearby pendulum / Release with momentum preserved
- **ESC**: Pause / Resume

### Mobile / Touch
- On-screen **Left / Right**, **Grab / Drop**, and **Jump** buttons appear automatically on touch devices (and can be toggled in **Settings -> On-Screen Touch Controls**).

---

## Three Playable Sectors

1. **Sector 01 — THE AWAKENING**: Gentle tutorial platforms, your first kinetic pendulum swing, checkpoint beacon, and energy cores.
2. **Sector 02 — THE LOST BRIDGE**: Moving stone ferries, vertical elevators, chained double-pendulum swings, and a pulsed energy beam.
3. **Sector 03 — THE CRIMSON FORGE**: Narrow obsidian pillars, patrolling plasma saw traps, timed laser barriers, and a triple-pendulum gauntlet to the final escape portal.

---

## Project Structure

- `package.json` — Dependencies and npm scripts (`dev`, `build`, `lint`)
- `index.html` — Entry HTML, metadata, and typography (`Cinzel`, `Plus Jakarta Sans`, `JetBrains Mono`)
- `src/main.tsx` — React entry point
- `src/App.tsx` — Full-viewport Game Shell, Title Screen, Level Select, How to Play, Settings, Leaderboard, Profile, HUD, and touch controls
- `src/styles.css` — Custom game styling, glass panels, responsive touch buttons, and Tailwind CSS v4 setup
- `src/game/Game.ts` — Phaser 3 + Matter.js physics platformer engine, procedural adventurer animations, parallax ruins, hazards, and particle effects
- `src/game/physics/Pendulum.ts` — Angular pendulum physics, pumping torque, momentum-preserving release, and glowing chain/orb rendering
- `src/game/levels/levels.ts` — Layout, themes, platforms, pendulums, hazards, checkpoints, and collectibles for all 3 sectors
- `src/game/audio/soundEngine.ts` — Procedural Web Audio API sound effects & ambient synth music
- `src/services/saveService.ts` — Guest progress & leaderboard via `localStorage`, plus optional Firebase Authentication & Cloud Firestore sync

---

## Optional Firebase Setup (Cloud Accounts & Leaderboard)

The game works out of the box in **Local Save Mode** using `localStorage`—no backend keys are required to play.

If you want to enable Cloud Accounts & Firestore Leaderboards:

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com/).
2. Enable **Authentication** (Email/Password and/or Google) and **Cloud Firestore**.
3. Create a `.env` file in the project root (copy `.env.example`) and fill in your Firebase Web App config:

```env
VITE_FIREBASE_API_KEY="your-api-key"
VITE_FIREBASE_AUTH_DOMAIN="your-project.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="your-project-id"
VITE_FIREBASE_STORAGE_BUCKET="your-project.appspot.com"
VITE_FIREBASE_MESSAGING_SENDER_ID="your-sender-id"
VITE_FIREBASE_APP_ID="your-app-id"
```

4. Restart `npm run dev`. The **Runner Profile** and **Leaderboard** screens will automatically switch to Cloud Sync.

---

## How to Push This Project to GitHub (Beginner Guide)

1. **Create a new repository on GitHub**:
   - Log in to [github.com](https://github.com) and click **New repository** (`+` icon at top right).
   - Name it `pendulum-escape-g0401`, keep **Initialize this repository with a README** unchecked, and click **Create repository**.

2. **Initialize Git in your project folder**:
   Open a terminal in the project root folder and run:

   ```bash
   git init
   git add .
   git commit -m "Initial commit: Pendulum Escape G0401"
   ```

3. **Connect and push to GitHub**:
   Replace `YOUR_USERNAME` with your GitHub username and run:

   ```bash
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/pendulum-escape-g0401.git
   git push -u origin main
   ```

Your complete game is now live on GitHub and ready to deploy to Vercel, Netlify, or GitHub Pages!
