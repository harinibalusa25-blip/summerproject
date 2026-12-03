require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "maze_escape",
  waitForConnections: true,
  connectionLimit: 10
});

const SECRET = process.env.JWT_SECRET || "development_secret_change_me";

function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Please sign in first." });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Your session expired. Sign in again." });
  }
}

app.post("/api/register", async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password || password.length < 8)
      return res.status(400).json({ error: "Enter username, email and a password of at least 8 characters." });
    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO players (username,email,password_hash) VALUES (?,?,?)",
      [username.trim(), email.trim().toLowerCase(), hash]
    );
    const token = jwt.sign({ id: result.insertId, username: username.trim() }, SECRET, { expiresIn: "7d" });
    res.json({ token, player: { id: result.insertId, username: username.trim() } });
  } catch (e) {
    res.status(400).json({ error: e.code === "ER_DUP_ENTRY" ? "That username or email is already registered." : "Registration failed. Check the database connection." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.execute("SELECT * FROM players WHERE email=?", [String(email || "").toLowerCase()]);
    if (!rows.length || !(await bcrypt.compare(password || "", rows[0].password_hash)))
      return res.status(401).json({ error: "Incorrect email or password." });
    const p = rows[0];
    const token = jwt.sign({ id: p.id, username: p.username }, SECRET, { expiresIn: "7d" });
    res.json({ token, player: { id: p.id, username: p.username } });
  } catch {
    res.status(500).json({ error: "Login failed. Check the database connection." });
  }
});

app.get("/api/me", auth, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT p.id,p.username,p.email,p.created_at,
      COUNT(s.id) games_played,
      COALESCE(SUM(s.won=1),0) wins,
      COALESCE(MAX(s.score),0) best_score,
      COALESCE(ROUND(AVG(NULLIF(s.efficiency,0)),2),0) avg_efficiency,
      COALESCE(SUM(s.coins_collected),0) coins_total
     FROM players p LEFT JOIN scores s ON p.id=s.player_id
     WHERE p.id=? GROUP BY p.id`, [req.user.id]
  );
  if (!rows.length) return res.status(404).json({ error: "Player not found." });
  res.json(rows[0]);
});

app.post("/api/scores", auth, async (req, res) => {
  const data = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const seed = Number(data.seed) >>> 0;
    const [game] = await conn.execute(
      "INSERT INTO games (level_number,maze_seed,mode) VALUES (?,?,?)",
      [Number(data.level) || 1, seed, data.mode === "local" ? "local" : "single"]
    );
    const [score] = await conn.execute(
      `INSERT INTO scores
       (player_id,game_id,score,won,moves,optimal_cost,actual_cost,efficiency,elapsed_seconds,coins_collected)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [req.user.id, game.insertId, Number(data.score)||0, !!data.won,
       Number(data.moves)||0, Number(data.optimalCost)||0, Number(data.actualCost)||0,
       Number(data.efficiency)||0, Number(data.elapsed)||0, Number(data.coins)||0]
    );

    const unlock = [];
    if (data.won) unlock.push("FIRST_ESCAPE");
    if (data.won && Number(data.efficiency) >= 99.9) unlock.push("PERFECT_ROUTE");
    if (Number(data.coins) >= 5) unlock.push("TREASURE_HUNTER");
    if (data.won && Number(data.lives) >= 2) unlock.push("SURVIVOR");
    if (data.won && Number(data.elapsed) < 60) unlock.push("SPEED_RUNNER");

    for (const code of unlock) {
      await conn.execute(
        `INSERT IGNORE INTO player_achievements (player_id,achievement_id)
         SELECT ?,id FROM achievements WHERE code=?`, [req.user.id, code]
      );
    }
    await conn.commit();
    res.json({ saved: true, scoreId: score.insertId, unlocked: unlock });
  } catch (e) {
    await conn.rollback();
    console.error(e);
    res.status(500).json({ error: "Could not save this game result." });
  } finally { conn.release(); }
});

app.get("/api/leaderboard", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.username,MAX(s.score) best_score,
       COUNT(s.id) games_played,COALESCE(MAX(s.efficiency),0) best_efficiency
       FROM players p JOIN scores s ON p.id=s.player_id
       WHERE s.won=1 GROUP BY p.id,p.username
       ORDER BY best_score DESC LIMIT 20`
    );
    res.json(rows);
  } catch { res.status(500).json({ error: "Leaderboard is unavailable." }); }
});

app.get("/api/achievements", auth, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT a.code,a.title,a.description,pa.unlocked_at,
     (pa.player_id IS NOT NULL) unlocked
     FROM achievements a LEFT JOIN player_achievements pa
     ON a.id=pa.achievement_id AND pa.player_id=? ORDER BY a.id`, [req.user.id]
  );
  res.json(rows);
});

app.get("/api/analytics", auth, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) games_played,COALESCE(SUM(won=1),0) wins,
     COALESCE(ROUND(AVG(NULLIF(efficiency,0)),2),0) avg_efficiency,
     COALESCE(AVG(elapsed_seconds),0) avg_time,
     COALESCE(SUM(coins_collected),0) coins_found
     FROM scores WHERE player_id=?`, [req.user.id]
  );
  res.json(rows[0]);
});

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Maze Escape running at http://localhost:${port}`));
