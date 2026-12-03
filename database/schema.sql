CREATE DATABASE IF NOT EXISTS maze_escape;
USE maze_escape;

CREATE TABLE IF NOT EXISTS players (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(40) NOT NULL UNIQUE,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS games (
  id INT AUTO_INCREMENT PRIMARY KEY,
  level_number INT NOT NULL,
  maze_seed BIGINT UNSIGNED NOT NULL,
  mode ENUM('single','local') NOT NULL DEFAULT 'single',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scores (
  id INT AUTO_INCREMENT PRIMARY KEY,
  player_id INT NOT NULL,
  game_id INT NOT NULL,
  score INT NOT NULL DEFAULT 0,
  won BOOLEAN NOT NULL DEFAULT FALSE,
  moves INT NOT NULL DEFAULT 0,
  optimal_cost INT NOT NULL DEFAULT 0,
  actual_cost INT NOT NULL DEFAULT 0,
  efficiency DECIMAL(6,2) NOT NULL DEFAULT 0,
  elapsed_seconds DECIMAL(10,2) NOT NULL DEFAULT 0,
  coins_collected INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_scores_player FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  CONSTRAINT fk_scores_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS achievements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS player_achievements (
  player_id INT NOT NULL,
  achievement_id INT NOT NULL,
  unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (player_id, achievement_id),
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE
);

INSERT IGNORE INTO achievements (code,title,description) VALUES
('FIRST_ESCAPE','First Escape','Complete your first maze.'),
('PERFECT_ROUTE','Perfect Navigator','Finish with 100% route efficiency.'),
('TREASURE_HUNTER','Treasure Hunter','Collect at least 5 coins in one round.'),
('SURVIVOR','Survivor','Win a round with at least 2 lives remaining.'),
('SPEED_RUNNER','Speed Runner','Complete a maze in under 60 seconds.');
