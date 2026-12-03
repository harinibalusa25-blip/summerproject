# MAZE ESCAPE — Beyond the Path

A full-stack upgrade of the original Maze Escape browser prototype. It preserves the dark neon visual style and adds branching mazes, Fog of War, weighted terrain, Dijkstra pathfinding, a pursuing enemy, local two-player competition, MySQL accounts, scores, leaderboard, analytics and achievements.

## Project structure

```text
maze-escape-upgraded/
├── database/
│   └── schema.sql          # MySQL database and tables
├── public/
│   ├── index.html          # Screens and controls
│   ├── style.css           # Existing dark/neon design, expanded
│   └── game.js             # Maze generation, Dijkstra, game rules and UI
├── .env.example            # Database and server settings template
├── package.json            # Node dependencies and scripts
├── server.js               # Express API, authentication and MySQL operations
└── README.md
```

## Requirements

- Node.js 18 or newer
- MySQL Server and MySQL Workbench (or another MySQL client)

## Setup

1. Extract the ZIP.
2. Open the extracted `maze-escape-upgraded` folder in VS Code.
3. In MySQL Workbench, open and run `database/schema.sql`.
4. Copy `.env.example` to a new file named `.env`.
5. Edit `.env` and enter your own MySQL password. Change `JWT_SECRET` to a long random value.
6. Open the VS Code terminal in the project folder and run:

```bash
npm install
npm start
```

7. Open `http://localhost:3000` in your browser.

Do not upload `.env` to GitHub. It contains private database settings.

## How the upgraded game works

- **Maze generation:** randomized Depth-First Search carves a connected maze. Additional walls are opened to create loops and multiple routes.
- **Weighted pathfinding:** ordinary floor costs 1 and muddy terrain costs 3. Dijkstra's algorithm finds the lowest-total-cost route, not simply the route with the fewest cells.
- **Fog of War:** only nearby cells are visible. The explored area grows as the player moves.
- **Hidden passages:** concealed route markers become visible when the player explores nearby cells.
- **Enemy:** the hunter uses the weighted route calculation to move toward the player.
- **Local multiplayer:** two people take turns on the same generated maze. The game compares their results at the end. This is pass-and-play on one computer, not online multiplayer.
- **Analytics and leaderboard:** results are saved through the Express API to MySQL. Sign in before playing if you want personal records saved.
- **Achievements:** server-side rules unlock achievements based on game results.

## Database tables

- `players`: registered accounts and password hashes
- `games`: level, seed and game mode
- `scores`: score, moves, weighted cost, efficiency, time and coins
- `achievements`: achievement definitions
- `player_achievements`: achievements unlocked by each player

## Important notes

- The game can be opened from the Node server at `http://localhost:3000`; do not double-click `index.html` when testing database features.
- Guest play works without signing in. To save leaderboard entries and personal analytics, register/sign in first.
- Passwords are hashed with bcrypt before being stored.
- The playable browser version runs Dijkstra in JavaScript so it works without a separate WebAssembly build step. `c-engine/weighted_pathfinding.c` provides the matching C implementation for the Data Structures using C part of the project. It is included as a standalone algorithm source and is not currently compiled into WebAssembly.
- For deployment, host the Node application on a Node-compatible service and use a hosted MySQL database. GitHub Pages alone cannot run the Express backend.
