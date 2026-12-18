// STEP 9: Editable profile name (saved on this device)
const PROFILE_KEY = "sudokupop-profile-name";
let profileName = localStorage.getItem(PROFILE_KEY) || "Player";

function applyProfile() {
  const title = document.querySelector("#screen-home h1");
  if (title) title.textContent = "Hi, " + profileName + "!";
  document.querySelectorAll(".avatar").forEach(a => {
    a.textContent = profileName.charAt(0).toUpperCase();
  });
  const sub = document.getElementById("complete-subtitle");
  if (sub && sub.textContent.includes("Player")) {
    sub.textContent = sub.textContent.replaceAll("Player", profileName);
  }
}

function editProfile() {
  const name = prompt("Your profile name:", profileName);
  if (name && name.trim()) {
    profileName = name.trim().slice(0, 20);
    localStorage.setItem(PROFILE_KEY, profileName);
    applyProfile();
  }
}

const homeTitle = document.querySelector("#screen-home h1");
if (homeTitle) {
  homeTitle.style.cursor = "pointer";
  homeTitle.title = "Tap to edit your profile name";
  homeTitle.addEventListener("click", editProfile);
}
applyProfile();// SudokuPop navigation
// This file controls actions: buttons, screens and filters.

function showScreen(name) {
  // Android app only: interstitial on puzzle completion (frequency-capped natively).
  // No-op on the web, where window.AndroidAds does not exist.
  if (name === "complete" && window.AndroidAds && window.AndroidAds.showInterstitial) {
    try { window.AndroidAds.showInterstitial(); } catch (e) {}
  }
  const target = document.getElementById("screen-" + name);

  if (!target) {
    alert("This screen is coming in the next step.");
    return;
  }

  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.remove("active");
  });

  target.classList.add("active");

  document.querySelectorAll(".nav-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.go === name);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Every button with data-go opens a screen.
// Example: data-go="modes" opens screen-modes.
document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => {
    showScreen(button.dataset.go);
  });
});

// Filter tabs on the Game Modes screen
document.querySelectorAll(".filter-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".filter-tab").forEach((item) => {
      item.classList.remove("active");
    });

    tab.classList.add("active");

    const filter = tab.dataset.filter;

    document.querySelectorAll(".mode-card").forEach((card) => {
      const shouldShow = filter === "all" || card.dataset.group === filter;
      card.style.display = shouldShow ? "flex" : "none";
    });
  });
});

// Mode cards: game screen arrives in Step 4
document.querySelectorAll(".mode-card").forEach((card) => {
  card.addEventListener("click", () => {
    showScreen("game");
  });
});// ---------------- Sudoku engine ----------------
const BASE_PUZZLES = [
  {
    puzzle: "530070000600195000098000060800060003400803001700020006060000280000419005000080079",
    solution: "534678912672195348198342567859761423426853791713924856961537284287419635345286179"
  },
  {
    puzzle: "003020600900305001001806400008102900700000008006708200002609500800203009005010300",
    solution: "483921657967345821251876493548132976729564138136798245372689514814253769695417382"
  }
];

const boardEl = document.getElementById("board");
const titleEl = document.getElementById("game-title");
const timerEl = document.getElementById("timer");
const mistakesEl = document.getElementById("mistakes");
const hintTextEl = document.getElementById("hint-text");
const progressEl = document.getElementById("progress-text");
const notesBtn = document.getElementById("notes-btn");
const hintCountEl = document.getElementById("hint-count");
const pauseBtn = document.getElementById("pause-btn");

let currentMode = "classic";
let solution = [];
let board = [];
let given = [];
let notes = [];
let selected = -1;
let mistakes = 0;
let hintsLeft = 3;
let notesMode = false;
let seconds = 0;
let paused = false;
let timerId = null;
let undoStack = [];
let redoStack = [];

function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function shuffledGroups() {
  const groups = shuffle([0, 1, 2]);
  return groups.flatMap((group) =>
    shuffle([0, 1, 2]).map((item) => group * 3 + item)
  );
}

function makePuzzle() {
  const base = BASE_PUZZLES[Math.floor(Math.random() * BASE_PUZZLES.length)];
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const rows = shuffledGroups();
  const cols = shuffledGroups();

  const transform = (text) => {
    const result = [];
    rows.forEach((row) => {
      cols.forEach((col) => {
        const value = Number(text[row * 9 + col]);
        result.push(value === 0 ? 0 : digits[value - 1]);
      });
    });
    return result;
  };

  return {
    puzzle: transform(base.puzzle),
    solution: transform(base.solution)
  };
}

function snapshot() {
  return {
    board: [...board],
    notes: notes.map((set) => [...set]),
    mistakes
  };
}

function restore(state) {
  board = [...state.board];
  notes = state.notes.map((items) => new Set(items));
  mistakes = state.mistakes;
  renderBoard();
}

function saveHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
}

function isPeer(a, b) {
  const rowA = Math.floor(a / 9), colA = a % 9;
  const rowB = Math.floor(b / 9), colB = b % 9;
  return rowA === rowB || colA === colB ||
    (Math.floor(rowA / 3) === Math.floor(rowB / 3) &&
     Math.floor(colA / 3) === Math.floor(colB / 3));
}

function hasConflict(index) {
  if (!board[index]) return false;
  return board.some((value, other) =>
    other !== index && value === board[index] && isPeer(index, other)
  );
}

function renderBoard() {
  boardEl.innerHTML = "";

  board.forEach((value, index) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.setAttribute("aria-label", "Row " + (Math.floor(index / 9) + 1) + ", column " + ((index % 9) + 1));

    if (given[index]) cell.classList.add("given");
    else if (value) cell.classList.add("user");
    if (selected >= 0 && index !== selected && isPeer(index, selected)) cell.classList.add("peer");
    if (selected >= 0 && value && value === board[selected]) cell.classList.add("same");
    if (index === selected) cell.classList.add("selected");
    if (hasConflict(index)) cell.classList.add("error");

    if (value) {
      cell.textContent = value;
    } else if (notes[index].size) {
      const notesEl = document.createElement("span");
      notesEl.className = "notes";
      for (let number = 1; number <= 9; number++) {
        const item = document.createElement("span");
        item.textContent = notes[index].has(number) ? number : "";
        notesEl.appendChild(item);
      }
      cell.appendChild(notesEl);
    }

    cell.addEventListener("click", () => {
      selected = index;
      renderBoard();
    });

    boardEl.appendChild(cell);
  });

  const filled = board.filter(Boolean).length;
  progressEl.textContent = filled + "/81";
  mistakesEl.textContent = mistakes + "/3";
  hintCountEl.textContent = hintsLeft;

  document.querySelectorAll("[data-number]").forEach((button) => {
    button.classList.toggle(
      "active",
      selected >= 0 && Number(button.dataset.number) === board[selected]
    );
  });
}

function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return minutes + ":" + secs;
}

function startTimer() {
  clearInterval(timerId);
  timerEl.textContent = formatTime(seconds);
  timerId = setInterval(() => {
    if (!paused && document.getElementById("screen-game").classList.contains("active")) {
      seconds++;
      timerEl.textContent = formatTime(seconds);
    }
  }, 1000);
}

function checkWin() {
  if (board.every((value, index) => value === solution[index])) {
    clearInterval(timerId);
    hintTextEl.textContent = "Puzzle solved. Walid is celebrating.";
    setTimeout(() => alert("Puzzle Solved! Time: " + formatTime(seconds)), 150);
  }
}

function startGame(mode = "classic") {
  currentMode = mode;
  const made = makePuzzle();
  solution = made.solution;
  board = made.puzzle;
  given = board.map((value) => value !== 0);
  notes = Array.from({ length: 81 }, () => new Set());
  selected = board.findIndex((value) => value === 0);
  mistakes = 0;
  hintsLeft = 3;
  notesMode = false;
  seconds = 0;
  paused = false;
  undoStack = [];
  redoStack = [];

  titleEl.textContent = mode === "daily" ? "Daily · Medium" : "Classic · Medium";
  hintTextEl.textContent = "Tap a cell, then tap a number. Walid is watching.";
  notesBtn.classList.remove("active");
  notesBtn.setAttribute("aria-pressed", "false");
  notesBtn.querySelector("span").textContent = "Notes OFF";
  pauseBtn.textContent = "⏸";

  renderBoard();
  startTimer();
}function enterNumber(number) {
  if (selected < 0 || given[selected] || paused) return;
  saveHistory();

  if (notesMode) {
    if (board[selected]) board[selected] = 0;
    if (notes[selected].has(number)) notes[selected].delete(number);
    else notes[selected].add(number);
    renderBoard();
    return;
  }

  board[selected] = number;
  notes[selected].clear();

  if (number !== solution[selected]) {
    mistakes++;
    hintTextEl.textContent = mistakes >= 3
      ? "Three mistakes. Tap New Puzzle to try again."
      : "That number does not fit there. Check its row, column and box.";
  } else {
    hintTextEl.textContent = "Correct. Keep the streak glowing.";
  }

  renderBoard();
  checkWin();
}

document.querySelectorAll("[data-number]").forEach((button) => {
  button.addEventListener("click", () => enterNumber(Number(button.dataset.number)));
});

document.getElementById("erase-btn").addEventListener("click", () => {
  if (selected < 0 || given[selected] || paused) return;
  saveHistory();
  board[selected] = 0;
  notes[selected].clear();
  renderBoard();
});

document.getElementById("undo-btn").addEventListener("click", () => {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
});

document.getElementById("redo-btn").addEventListener("click", () => {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
});

notesBtn.addEventListener("click", () => {
  notesMode = !notesMode;
  notesBtn.classList.toggle("active", notesMode);
  notesBtn.setAttribute("aria-pressed", String(notesMode));
  notesBtn.querySelector("span").textContent = notesMode ? "Notes ON" : "Notes OFF";
});

document.getElementById("hint-btn").addEventListener("click", () => {
  if (hintsLeft <= 0 || paused) {
    hintTextEl.textContent = "No hints left in this puzzle.";
    return;
  }

  let index = selected;
  if (index < 0 || given[index] || board[index] === solution[index]) {
    index = board.findIndex((value, i) => value !== solution[i]);
  }
  if (index < 0) return;

  saveHistory();
  selected = index;
  board[index] = solution[index];
  notes[index].clear();
  hintsLeft--;
  hintTextEl.textContent = "Walid placed " + solution[index] + " for you.";
  renderBoard();
  checkWin();
});

pauseBtn.addEventListener("click", () => {
  paused = !paused;
  pauseBtn.textContent = paused ? "▶" : "⏸";
  hintTextEl.textContent = paused ? "Paused. Take a breath." : "Back to the grid.";
});

document.getElementById("new-game-btn").addEventListener("click", () => startGame(currentMode));

document.querySelectorAll(".mode-card").forEach((card) => {
  card.addEventListener("click", () => {
    const mode = card.dataset.mode;
    if (mode === "classic" || mode === "daily") {
      startGame(mode);
    } else {
      showScreen("modes");
      alert("This mode is coming soon. Classic and Daily are playable now.");
    }
  });
});

document.querySelectorAll('[data-go="game"]').forEach((button) => {
  button.addEventListener("click", () => startGame("classic"));
});

startGame("classic");// ---------------- Completion screen ----------------
function checkWin() {
  if (!board.every((value, index) => value === solution[index])) return;

  clearInterval(timerId);
  hintTextEl.textContent = "Puzzle solved. Walid is celebrating.";

  const hintsUsed = 3 - hintsLeft;
  const xp = Math.max(50, 150 - mistakes * 10 - hintsUsed * 5);
  const coins = Math.max(20, 65 - mistakes * 5 - hintsUsed * 3);
  const accuracy = Math.max(0, Math.round(((81 - mistakes) / 81) * 100));

  document.getElementById("complete-subtitle").textContent =
    (currentMode === "daily" ? "Daily Medium" : "Classic Medium") + " · Crisp logic, Player!";
  document.getElementById("reward-xp").textContent = "+" + xp + " XP";
  document.getElementById("reward-coins").textContent = "+" + coins + " Coins";
  document.getElementById("complete-time").textContent = formatTime(seconds);
  document.getElementById("complete-accuracy").textContent = accuracy + "%";
  document.getElementById("complete-mistakes").textContent = mistakes;
  document.getElementById("complete-hints").textContent = hintsUsed;

  setTimeout(() => showScreen("complete"), 500);
}

document.getElementById("play-again-btn").addEventListener("click", () => {
  startGame(currentMode);
  showScreen("game");
});

document.getElementById("share-btn").addEventListener("click", async () => {
  const text = "I solved a SudokuPop puzzle in " + formatTime(seconds) + " with " + mistakes + " mistakes.";

  if (navigator.share) {
    try {
      await navigator.share({ title: "SudokuPop", text });
    } catch (error) {
      // User closed the share menu.
    }
  } else if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    alert("Result copied.");
  } else {
    alert(text);
  }
});

// Secret preview: tap Player's avatar 5 times to see the completion screen.
let avatarTaps = 0;
document.querySelector(".avatar").addEventListener("click", () => {
  avatarTaps++;
  if (avatarTaps >= 5) {
    avatarTaps = 0;
    showScreen("complete");
  }
});// ---------------- Save progress ----------------
const SAVE_KEY = "sudokupop-save-v1";

function saveProgress() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      currentMode,
      solution,
      board,
      given,
      notes: notes.map((set) => [...set]),
      selected,
      mistakes,
      hintsLeft,
      seconds
    }));

    const filled = board.filter(Boolean).length;
    const continueButton = document.querySelector('.mascot-card [data-go="game"]');
    if (continueButton) {
      continueButton.textContent = "▶ Continue Classic · " + filled + "/81";
    }
  } catch (error) {
    // Saving is unavailable in some previews; the game still works.
  }
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!saved || saved.board?.length !== 81 || saved.solution?.length !== 81) return false;
    if (saved.board.every((value, index) => value === saved.solution[index])) return false;

    currentMode = saved.currentMode || "classic";
    solution = saved.solution;
    board = saved.board;
    given = saved.given;
    notes = saved.notes.map((items) => new Set(items));
    selected = saved.selected;
    mistakes = saved.mistakes || 0;
    hintsLeft = saved.hintsLeft ?? 3;
    seconds = saved.seconds || 0;
    notesMode = false;
    paused = false;
    undoStack = [];
    redoStack = [];

    titleEl.textContent = currentMode === "daily" ? "Daily · Medium" : "Classic · Medium";
    hintTextEl.textContent = "Welcome back. Your puzzle was saved.";
    notesBtn.classList.remove("active");
    notesBtn.setAttribute("aria-pressed", "false");
    notesBtn.querySelector("span").textContent = "Notes OFF";
    pauseBtn.textContent = "⏸";
    renderBoard();
    startTimer();
    return true;
  } catch (error) {
    return false;
  }
}

// Save after every board change.
const renderBoardWithoutSaving = renderBoard;
renderBoard = function () {
  renderBoardWithoutSaving();
  saveProgress();
};

// Save the timer too, even if no number was entered.
setInterval(saveProgress, 5000);
window.addEventListener("beforeunload", saveProgress);

// Restore the saved puzzle when the app opens.
loadProgress();
saveProgress();// Continue resumes the saved puzzle; Daily starts a Daily puzzle.
const continueButton = document.querySelector('.mascot-card [data-go="game"]');
if (continueButton) {
  const cleanContinue = continueButton.cloneNode(true);
  continueButton.replaceWith(cleanContinue);
  cleanContinue.addEventListener("click", () => showScreen("game"));
}

const dailyButton = document.querySelector('.daily-card [data-go="game"]');
if (dailyButton) {
  const cleanDaily = dailyButton.cloneNode(true);
  dailyButton.replaceWith(cleanDaily);
  cleanDaily.addEventListener("click", () => {
    startGame("daily");
    showScreen("game");
  });
}
saveProgress();// STEP 10: Ranks + Profile name sync
function syncProfileScreens() {
  document.querySelectorAll(".profile-name-text").forEach(el => {
    el.textContent = profileName;
  });
}
const editProfileBtn = document.getElementById("edit-profile-btn");
if (editProfileBtn) {
  editProfileBtn.addEventListener("click", () => {
    editProfile();
    syncProfileScreens();
  });
}
document.addEventListener("click", () => setTimeout(syncProfileScreens, 0));
syncProfileScreens();// STEP 11: Real Daily — same puzzle for everyone today + real reset time
function seededRandom(seed) {
  let s = seed;
  return function () {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
const originalStartGame = startGame;
startGame = function (mode = "classic") {
  if (mode !== "daily") return originalStartGame(mode);
  const today = new Date();
  const seed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const realRandom = Math.random;
  Math.random = seededRandom(seed);
  try { originalStartGame("daily"); } finally { Math.random = realRandom; }
};
function updateDailyCard() {
  const now = new Date();
  const day = now.toLocaleDateString("en-GB", { weekday: "long" });
  const title = document.querySelector(".daily-card h2");
  if (title) title.textContent = day + " Medium";
  const midnight = new Date(now); midnight.setHours(24, 0, 0, 0);
  const left = midnight - now;
  const h = String(Math.floor(left / 3600000)).padStart(2, "0");
  const m = String(Math.floor(left % 3600000 / 60000)).padStart(2, "0");
  const eyebrow = document.querySelector(".daily-card .eyebrow");
if (eyebrow) eyebrow.textContent = "Daily Challenge";
const info = document.querySelector(".daily-card p:not(.eyebrow)");
  if (info) info.textContent = "+120 XP · Same puzzle for everyone today · Resets in " + h + "h " + m + "m";
}
updateDailyCard();
setInterval(updateDailyCard, 60000);// STEP 12: Real XP, coins, level and streak (saved on this device)
const STATS_KEY = "sudokupop-stats-v1";
let stats = JSON.parse(localStorage.getItem(STATS_KEY) || "null") ||
  { xp: 0, coins: 0, level: 1, streak: 0, lastDay: "" };
function saveStats() { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); }
function applyStats() {
  document.querySelectorAll(".pill").forEach(p => {
    if (p.textContent.includes("🔥")) p.textContent = "🔥 " + stats.streak;
    if (p.textContent.includes("🪙")) p.textContent = "🪙 " + stats.coins.toLocaleString();
  });
  document.querySelectorAll(".small-text, .profile-card p, .rank-you p").forEach(el => {
    if (el.textContent.includes("Level")) el.textContent = "Level " + stats.level + " Solver" + (el.closest(".rank-you") ? " · You" : "");
  });
  const xpRow = document.querySelector(".xp-row");
  if (xpRow) {
    xpRow.querySelector("span").textContent = "XP to Level " + (stats.level + 1);
    xpRow.querySelector("strong").textContent = stats.xp.toLocaleString() + " / 1,500 XP";
  }
  const fill = document.querySelector(".progress-fill");
  if (fill) fill.style.width = Math.min(100, stats.xp / 15) + "%";
  const mascotText = document.querySelector(".mascot-row p");
  if (mascotText) mascotText.textContent = '"Ready to keep your ' + stats.streak + '-day streak glowing? Today\'s grid is crisp!"';
  document.querySelectorAll(".stat-card").forEach(card => {
    if (card.textContent.includes("Day streak")) card.querySelector("strong").textContent = stats.streak;
    if (card.textContent.includes("Coins")) card.querySelector("strong").textContent = stats.coins.toLocaleString();
    if (card.textContent.includes("Total XP")) card.querySelector("strong").textContent = stats.xp.toLocaleString();
  });
  const rankXp = document.querySelector(".rank-you b");
  if (rankXp) rankXp.textContent = stats.xp.toLocaleString() + " XP";
}
const originalCheckWin = checkWin;
let rewardGiven = false;
checkWin = function () {
  const solved = board.every((value, index) => value === solution[index]);
  originalCheckWin();
  if (solved && !rewardGiven) {
    rewardGiven = true;
    const hintsUsed = 3 - hintsLeft;
    stats.xp += Math.max(50, 150 - mistakes * 10 - hintsUsed * 5);
    stats.coins += Math.max(20, 65 - mistakes * 5 - hintsUsed * 3);
    while (stats.xp >= 1500) { stats.xp -= 1500; stats.level++; }
    const today = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    if (stats.lastDay === yesterday) stats.streak++;
    else if (stats.lastDay !== today) stats.streak = Math.max(1, stats.streak);
    stats.lastDay = today;
    saveStats(); applyStats();
  }
  if (!solved) rewardGiven = false;
};
applyStats();// STEP 13: Real Daily Missions + Badges (saved on this device)
const MISSIONS_KEY = "sudokupop-missions-v1";
let missions = JSON.parse(localStorage.getItem(MISSIONS_KEY) || "null") ||
  { day: "", classicWins: 0, noHintWin: 0, classicReward: false, noHintReward: false, flameBadge: "", cleanBadge: "" };
function saveMissions() { localStorage.setItem(MISSIONS_KEY, JSON.stringify(missions)); }
function resetMissionsIfNewDay() {
  const today = new Date().toDateString();
  if (missions.day !== today) {
    missions.day = today; missions.classicWins = 0; missions.noHintWin = 0;
    missions.classicReward = false; missions.noHintReward = false; saveMissions();
  }
}
function applyMissions() {
  resetMissionsIfNewDay();
  const cards = document.querySelectorAll(".mission");
  if (cards[0]) cards[0].querySelector("strong").textContent = Math.min(3, missions.classicWins) + "/3" + (missions.classicWins >= 3 ? " ✅" : "");
  if (cards[1]) cards[1].querySelector("strong").textContent = missions.noHintWin + "/1" + (missions.noHintWin ? " ✅" : "");
  const done = (missions.classicWins >= 3 ? 1 : 0) + (missions.noHintWin ? 1 : 0);
  document.querySelectorAll(".section-title span").forEach(el => {
    if (el.textContent.includes("done")) el.textContent = done + " / 2 done";
  });
  const badges = document.querySelectorAll(".badge");
  if (badges[0]) {
    badges[0].querySelector("p").textContent = missions.flameBadge ? "Unlocked " + missions.flameBadge : "Reach a 7-day streak";
    badges[0].style.opacity = missions.flameBadge ? "1" : "0.55";
  }
  if (badges[1]) {
    badges[1].querySelector("p").textContent = missions.cleanBadge ? "Unlocked " + missions.cleanBadge : "Win with 0 mistakes";
    badges[1].style.opacity = missions.cleanBadge ? "1" : "0.55";
  }
}
const checkWinBeforeMissions = checkWin;
let missionGiven = false;
checkWin = function () {
  const solved = board.every((value, index) => value === solution[index]);
  checkWinBeforeMissions();
  if (solved && !missionGiven) {
    missionGiven = true;
    resetMissionsIfNewDay();
    if (currentMode === "classic") missions.classicWins++;
    if (hintsLeft === 3) missions.noHintWin = 1;
    if (missions.classicWins >= 3 && !missions.classicReward) { missions.classicReward = true; stats.xp += 75; }
    if (missions.noHintWin && !missions.noHintReward) { missions.noHintReward = true; stats.coins += 50; }
    const todayText = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    if (stats.streak >= 7 && !missions.flameBadge) missions.flameBadge = todayText;
    if (mistakes === 0 && !missions.cleanBadge) missions.cleanBadge = todayText;
    saveMissions(); saveStats(); applyStats(); applyMissions();
  }
  if (!solved) missionGiven = false;
};
applyMissions();// STEP 14: Time Attack + Training modes + mode navigation fix
let countdownId = null;
function stopCountdown() { if (countdownId) clearInterval(countdownId); countdownId = null; }
function startTimeAttack() {
  stopCountdown(); exitMini();
  startGame("classic");
  currentMode = "time-attack";
  titleEl.textContent = "Time Attack · 3:00";
  hintTextEl.textContent = "Beat the clock, Walid!";
  showScreen("game");
  let left = 180;
  timerEl.textContent = formatTime(left);
  countdownId = setInterval(() => {
    if (paused || !document.getElementById("screen-game").classList.contains("active")) return;
    left--;
    timerEl.textContent = formatTime(Math.max(0, left));
    if (left <= 0) {
      stopCountdown(); paused = true;
      hintTextEl.textContent = "Time is up!";
      alert("Time is up! Tap New Puzzle or choose another mode.");
    }
  }, 1000);
}
function startTraining() {
  stopCountdown(); exitMini();
  startGame("classic");
  currentMode = "training";
  hintsLeft = 99;
  titleEl.textContent = "Training · Guided";
  hintTextEl.textContent = "Training: unlimited hints. Tap Hint whenever you are stuck.";
  renderBoard();
  showScreen("game");
}
document.querySelectorAll(".mode-card").forEach(card => {
  card.addEventListener("click", event => {
    const mode = card.dataset.mode;
    if (mode === "time-attack") { event.stopImmediatePropagation(); startTimeAttack(); }
    else if (mode === "training") { event.stopImmediatePropagation(); startTraining(); }
    else if (mode === "classic" || mode === "daily") { stopCountdown(); showScreen("game"); }
  }, true);
});
document.querySelectorAll(".quick-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.textContent.includes("Time Attack")) { event.stopImmediatePropagation(); startTimeAttack(); }
  }, true);
});// STEP 15: Diagonal + Killer modes
function makeDiagonalPuzzle() {
  const grid = Array(81).fill(0);
  const ok = (i, n) => {
    const r = Math.floor(i / 9), c = i % 9;
    for (let k = 0; k < 9; k++) {
      if (grid[r * 9 + k] === n || grid[k * 9 + c] === n) return false;
      const br = Math.floor(r / 3) * 3 + Math.floor(k / 3), bc = Math.floor(c / 3) * 3 + k % 3;
      if (grid[br * 9 + bc] === n) return false;
    }
    if (r === c) for (let k = 0; k < 9; k++) if (grid[k * 9 + k] === n) return false;
    if (r + c === 8) for (let k = 0; k < 9; k++) if (grid[k * 9 + 8 - k] === n) return false;
    return true;
  };
  const solve = i => {
    if (i === 81) return true;
    const nums = [1,2,3,4,5,6,7,8,9].sort(() => Math.random() - 0.5);
    for (const n of nums) if (ok(i, n)) { grid[i] = n; if (solve(i + 1)) return true; grid[i] = 0; }
    return false;
  };
  solve(0);
  const puzzle = [...grid];
  [...Array(81).keys()].sort(() => Math.random() - 0.5).slice(0, 49).forEach(i => puzzle[i] = 0);
  return { puzzle, solution: grid };
}
let diagonalMode = false, killerMode = false;
function startDiagonal() {
  stopCountdown(); exitMini(); startGame("classic");
  const made = makeDiagonalPuzzle();
  solution = made.solution; board = made.puzzle;
  given = board.map(v => v !== 0); selected = board.findIndex(v => v === 0);
  currentMode = "diagonal"; diagonalMode = true; killerMode = false;
  titleEl.textContent = "Diagonal · Medium";
  hintTextEl.textContent = "Both X diagonals must also hold 1–9.";
  renderBoard(); showScreen("game");
}
function startKiller() {
  stopCountdown(); exitMini(); startGame("classic");
  currentMode = "killer"; killerMode = true; diagonalMode = false;
  titleEl.textContent = "Killer · Hard";
  hintTextEl.textContent = "Numbers in each pair cage must add up to the small sum.";
  renderBoard(); showScreen("game");
}
const renderBoardBeforeModes = renderBoard;
renderBoard = function () {
  renderBoardBeforeModes();
  const cells = boardEl.querySelectorAll(".cell");
  cells.forEach((cell, i) => {
    const r = Math.floor(i / 9), c = i % 9;
    if (diagonalMode && (r === c || r + c === 8)) cell.classList.add("diagonal-cell");
    if (killerMode && c % 2 === 0 && c < 8) {
      const sum = document.createElement("span");
      sum.className = "cage-sum";
      sum.textContent = solution[i] + solution[i + 1];
      cell.appendChild(sum);
    }
  });
};
document.querySelectorAll(".mode-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.dataset.mode === "diagonal") { event.stopImmediatePropagation(); startDiagonal(); }
    else if (card.dataset.mode === "killer") { event.stopImmediatePropagation(); startKiller(); }
    else if (card.dataset.mode !== "time-attack" && card.dataset.mode !== "training") { diagonalMode = false; killerMode = false; }
  }, true);
});
document.querySelectorAll(".quick-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.textContent.includes("Killer")) { event.stopImmediatePropagation(); startKiller(); }
  }, true);
});// STEP 16: Mini 6x6 mode
let miniMode = false;
function makeMiniPuzzle() {
  const base = [1,2,3,4,5,6, 4,5,6,1,2,3, 2,3,1,5,6,4, 5,6,4,2,3,1, 3,1,2,6,4,5, 6,4,5,3,1,2];
  const digits = [1,2,3,4,5,6].sort(() => Math.random() - 0.5);
  const solution6 = base.map(n => digits[n - 1]);
  const puzzle6 = [...solution6];
  [...Array(36).keys()].sort(() => Math.random() - 0.5).slice(0, 18).forEach(i => puzzle6[i] = 0);
  return { puzzle: puzzle6, solution: solution6 };
}
function startMini() {
  stopCountdown(); startGame("classic");
  const made = makeMiniPuzzle();
  solution = made.solution; board = made.puzzle;
  given = board.map(v => v !== 0);
  notes = Array.from({ length: 36 }, () => new Set());
  selected = board.findIndex(v => v === 0);
  currentMode = "mini"; miniMode = true; diagonalMode = false; killerMode = false;
  titleEl.textContent = "Mini Sudoku · 6×6";
  hintTextEl.textContent = "Quick 6×6 grid. Numbers 1 to 6 only.";
  boardEl.classList.add("mini-board");
  document.querySelectorAll("[data-number]").forEach(b => {
    b.style.display = Number(b.dataset.number) > 6 ? "none" : "";
  });
  renderBoard(); showScreen("game");
}
function exitMini() {
  if (!miniMode) return;
  miniMode = false;
  boardEl.classList.remove("mini-board");
  document.querySelectorAll("[data-number]").forEach(b => b.style.display = "");
}
const renderBoardBeforeMini = renderBoard;
renderBoard = function () {
  if (!miniMode) return renderBoardBeforeMini();
  boardEl.innerHTML = "";
  board.forEach((value, index) => {
    const cell = document.createElement("button");
    cell.type = "button"; cell.className = "cell mini-cell";
    if (given[index]) cell.classList.add("given");
    else if (value) cell.classList.add("user");
    if (index === selected) cell.classList.add("selected");
    if (value && value !== solution[index]) cell.classList.add("error");
    cell.textContent = value || "";
    cell.addEventListener("click", () => { selected = index; renderBoard(); });
    boardEl.appendChild(cell);
  });
  progressEl.textContent = board.filter(Boolean).length + "/36";
  mistakesEl.textContent = mistakes + "/3";
  hintCountEl.textContent = hintsLeft;
};
const enterNumberBeforeMini = enterNumber;
enterNumber = function (number) {
  if (!miniMode) return enterNumberBeforeMini(number);
  if (selected < 0 || given[selected] || paused || number > 6) return;
  board[selected] = number;
  if (number !== solution[selected]) { mistakes++; hintTextEl.textContent = "That number does not fit there."; }
  else hintTextEl.textContent = "Correct. Keep going!";
  renderBoard();
  if (board.every((v, i) => v === solution[i])) {
    hintTextEl.textContent = "Mini solved. Walid is celebrating!";
    setTimeout(() => showScreen("complete"), 500);
  }
};
document.querySelectorAll(".mode-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.dataset.mode === "mini") { event.stopImmediatePropagation(); startMini(); }
    else exitMini();
  }, true);
});
document.querySelectorAll(".quick-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.textContent.includes("Mini")) { event.stopImmediatePropagation(); startMini(); }
  }, true);
});// STEP 17: Multiplayer Duel — race a friend on the exact same board
function startDuel(code) {
  stopCountdown(); exitMini();
  const realRandom = Math.random;
  Math.random = seededRandom(code);
  try { startGame("classic"); } finally { Math.random = realRandom; }
  currentMode = "duel";
  titleEl.textContent = "Duel · Code " + code;
  hintTextEl.textContent = "Same board as your friend. Fastest solve wins!";
  showScreen("game");
}
async function createDuel() {
  const code = Math.floor(100000 + Math.random() * 900000);
  const link = location.href.split("?")[0] + "?duel=" + code;
  startDuel(code);
  const text = "Race me on SudokuPop! Same board, fastest solve wins: " + link;
  if (navigator.share) { try { await navigator.share({ title: "SudokuPop Duel", text }); } catch (e) {} }
  else if (navigator.clipboard) { await navigator.clipboard.writeText(text); alert("Duel link copied. Send it to your friend!"); }
}
document.querySelectorAll(".mode-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.dataset.mode === "multiplayer") { event.stopImmediatePropagation(); createDuel(); }
  }, true);
});
const duelParam = new URLSearchParams(location.search).get("duel");
if (duelParam) startDuel(Number(duelParam));// STEP 18: Honest Ranks — no fake people
document.querySelectorAll(".rank-card:not(.rank-you)").forEach(card => card.remove());
const youCard = document.querySelector(".rank-you");
if (youCard) {
  youCard.querySelector("span").textContent = "🥇";
  const invite = document.createElement("article");
  invite.className = "card";
  invite.innerHTML = "<h2>Race your friends</h2><p>Send a Duel link. Same board, fastest solve wins. Their result beats yours only if their time is faster.</p>";
  const btn = document.createElement("button");
  btn.className = "primary-button"; btn.type = "button"; btn.textContent = "⚔️ Create Duel Link";
  btn.addEventListener("click", createDuel);
  invite.appendChild(btn);
  youCard.after(invite);
}
applyStats();// STEP 19: Difficulty levels + Game Over + real Personal Record
let difficulty = localStorage.getItem("sudokupop-difficulty") || "Medium";
function applyDifficulty() {
  const target = { Easy: 45, Medium: 32, Hard: 26, Expert: 22 }[difficulty] || 32;
  let filled = board.filter(Boolean).length;
  if (filled < target) {
    const empty = board.map((v, i) => v ? -1 : i).filter(i => i >= 0).sort(() => Math.random() - 0.5);
    while (filled < target && empty.length) { const i = empty.pop(); board[i] = solution[i]; filled++; }
  } else if (filled > target) {
    const full = board.map((v, i) => v ? i : -1).filter(i => i >= 0).sort(() => Math.random() - 0.5);
    while (filled > target && full.length) { const i = full.pop(); board[i] = 0; filled--; }
  }
  given = board.map(v => v !== 0);
  selected = board.findIndex(v => v === 0);
  titleEl.textContent = "Classic · " + difficulty;
  renderBoard();
}
document.querySelectorAll(".mode-card").forEach(card => {
  card.addEventListener("click", event => {
    if (card.dataset.mode !== "classic") return;
    event.stopImmediatePropagation(); exitMini(); diagonalMode = false; killerMode = false; stopCountdown();
    const choice = prompt("Difficulty: Easy, Medium, Hard or Expert", difficulty);
    if (choice && ["Easy","Medium","Hard","Expert"].includes(choice.trim())) {
      difficulty = choice.trim();
      localStorage.setItem("sudokupop-difficulty", difficulty);
    }
    startGame("classic"); applyDifficulty(); showScreen("game");
  }, true);
});
const enterNumberBeforeGameOver = enterNumber;
enterNumber = function (number) {
  if (mistakes >= 3 && !miniMode) { hintTextEl.textContent = "Game over. Tap New Puzzle to try again."; return; }
  enterNumberBeforeGameOver(number);
  if (mistakes >= 3 && !miniMode) {
    paused = true;
    hintTextEl.textContent = "Game over: 3 mistakes. Tap New Puzzle.";
    setTimeout(() => alert("Game over! 3 mistakes. Tap New Puzzle to try again."), 200);
  }
};
const checkWinBeforeRecord = checkWin;
checkWin = function () {
  const solved = board.every((value, index) => value === solution[index]);
  checkWinBeforeRecord();
  if (!solved) return;
  const key = "sudokupop-best-" + currentMode;
  const best = Number(localStorage.getItem(key) || 0);
  const eyebrow = document.querySelector(".complete-eyebrow");
  if (!best || seconds < best) {
    localStorage.setItem(key, seconds);
    if (eyebrow) eyebrow.textContent = "New Personal Record!";
  } else if (eyebrow) eyebrow.textContent = "Personal best: " + formatTime(best);
  const achievement = document.querySelector(".achievement-card");
  if (achievement) {
    if (seconds < 420) {
      achievement.style.display = "";
      achievement.querySelector("h2").textContent = "Speed Demon 🏆";
      achievement.querySelector("p").textContent = "Solved in under 7 minutes!";
    } else achievement.style.display = "none";
  }
  const profileBadges = document.querySelector("#screen-profile .card:last-child p");
  if (profileBadges) {
    const earned = [];
    if (missions.flameBadge) earned.push("🏅 7-Day Flame");
    if (missions.cleanBadge) earned.push("🧩 Clean Grid");
    profileBadges.textContent = earned.length ? earned.join("  ·  ") : "No badges yet. Win with 0 mistakes!";
  }
};// STEP 20: Final polish — New Puzzle / Play Again keep the mode, Mini tools work
function restartCurrentMode() {
  paused = false;
  if (currentMode === "mini") return startMini();
  if (currentMode === "diagonal") return startDiagonal();
  if (currentMode === "killer") return startKiller();
  if (currentMode === "time-attack") return startTimeAttack();
  if (currentMode === "training") return startTraining();
  if (currentMode === "duel") return createDuel();
  exitMini(); diagonalMode = false; killerMode = false; stopCountdown();
  startGame(currentMode === "daily" ? "daily" : "classic");
  if (currentMode === "classic") applyDifficulty();
  showScreen("game");
}
["new-game-btn", "play-again-btn"].forEach(id => {
  const oldBtn = document.getElementById(id);
  if (!oldBtn) return;
  const newBtn = oldBtn.cloneNode(true);
  oldBtn.replaceWith(newBtn);
  newBtn.addEventListener("click", restartCurrentMode);
});
document.getElementById("hint-btn").addEventListener("click", event => {
  if (!miniMode) return;
  event.stopImmediatePropagation();
  if (hintsLeft <= 0) { hintTextEl.textContent = "No hints left."; return; }
  let i = selected;
  if (i < 0 || given[i] || board[i] === solution[i]) i = board.findIndex((v, j) => v !== solution[j]);
  if (i < 0) return;
  selected = i; board[i] = solution[i]; hintsLeft--;
  hintTextEl.textContent = "Walid placed " + solution[i] + " for you.";
  renderBoard();
  if (board.every((v, j) => v === solution[j])) setTimeout(() => showScreen("complete"), 500);
}, true);
document.getElementById("erase-btn").addEventListener("click", event => {
  if (!miniMode) return;
  event.stopImmediatePropagation();
  if (selected >= 0 && !given[selected]) { board[selected] = 0; renderBoard(); }
}, true);
// STEP 21: Live online Duel via Supabase Realtime
const SUPABASE_URL = "https://baumabgzceqqqxyqkefy.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_dZAZfKNiXP9nFyalQrO9JA_5zR2CbjQ";
let duelChannel = null, duelPlayerId = Math.random().toString(36).slice(2, 8), duelOpponent = null;
function duelBar() {
  let bar = document.getElementById("duel-bar");
  if (!bar) {
    bar = document.createElement("article");
    bar.id = "duel-bar"; bar.className = "card";
    bar.innerHTML = '<strong>⚔️ Live Duel</strong><p id="duel-status">Connecting…</p>' +
      '<div class="progress"><div class="progress-fill" id="duel-opponent-fill" style="width:0%"></div></div>' +
      '<p id="duel-opponent-text">Waiting for your friend to join…</p>';
    boardEl.before(bar);
  }
  bar.style.display = "";
  return bar;
}
function duelSend(type, extra) {
  if (!duelChannel) return;
  duelChannel.send({ type: "broadcast", event: "duel",
    payload: Object.assign({ type, player: duelPlayerId, name: profileName,
      filled: board.filter(Boolean).length, seconds }, extra || {}) });
}
function joinLiveDuel(code) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase) return false;
  duelBar();
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  if (duelChannel) client.removeChannel(duelChannel);
  duelChannel = client.channel("sudokupop-duel-" + code, { config: { broadcast: { self: false } } });
  duelChannel.on("broadcast", { event: "duel" }, ({ payload }) => {
    if (!payload || payload.player === duelPlayerId) return;
    duelOpponent = payload;
    const status = document.getElementById("duel-status");
    const fill = document.getElementById("duel-opponent-fill");
    const text = document.getElementById("duel-opponent-text");
    if (status) status.textContent = "🟢 " + (payload.name || "Friend") + " is live!";
    if (fill) fill.style.width = Math.round(payload.filled / 81 * 100) + "%";
    if (text) text.textContent = (payload.name || "Friend") + ": " + payload.filled + "/81 · " + formatTime(payload.seconds || 0);
    if (payload.type === "win") {
      hintTextEl.textContent = (payload.name || "Your friend") + " solved it first in " + formatTime(payload.seconds || 0) + "!";
      alert("⚔️ " + (payload.name || "Your friend") + " won the duel in " + formatTime(payload.seconds || 0) + "!");
    }
    if (payload.type === "join") duelSend("progress");
  }).subscribe(state => {
    const status = document.getElementById("duel-status");
    if (state === "SUBSCRIBED") { if (status) status.textContent = "🟢 Live. Waiting for your friend…"; duelSend("join"); }
    else if (status) status.textContent = "Connecting… (" + state + ")";
  });
  return true;
}
const startDuelBeforeLive = startDuel;
startDuel = function (code) {
  startDuelBeforeLive(code);
  if (!joinLiveDuel(code)) {
    const bar = duelBar();
    document.getElementById("duel-status").textContent = "Link duel (Supabase not connected yet)";
    document.getElementById("duel-opponent-text").textContent = "Same board as your friend. Fastest solve wins!";
  }
};
const enterNumberBeforeLive = enterNumber;
enterNumber = function (number) {
  enterNumberBeforeLive(number);
  if (currentMode === "duel") duelSend(board.every((v, i) => v === solution[i]) ? "win" : "progress");
};
if (duelParam) joinLiveDuel(Number(duelParam));

// STEP 22: Real Killer cages (irregular shapes, sizes 2-4)
let killerCages = [];
function makeKillerCages() {
  const cageOf = Array(81).fill(-1); const cages = [];
  const order = [...Array(81).keys()].sort(() => Math.random() - 0.5);
  for (const start of order) {
    if (cageOf[start] >= 0) continue;
    const size = 2 + Math.floor(Math.random() * 3);
    const cage = [start]; cageOf[start] = cages.length;
    while (cage.length < size) {
      const frontier = [];
      cage.forEach(i => {
        const r = Math.floor(i / 9), c = i % 9;
        [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].forEach(([nr,nc]) => {
          if (nr>=0 && nr<9 && nc>=0 && nc<9 && cageOf[nr*9+nc] < 0) frontier.push(nr*9+nc);
        });
      });
      if (!frontier.length) break;
      const next = frontier[Math.floor(Math.random() * frontier.length)];
      cage.push(next); cageOf[next] = cages.length;
    }
    cages.push(cage);
  }
  return cages.map(cells => ({ cells, sum: cells.reduce((t, i) => t + solution[i], 0) }));
}
const startKillerBeforeCages = startKiller;
startKiller = function () {
  startKillerBeforeCages();
  killerCages = makeKillerCages();
  hintTextEl.textContent = "Numbers in each dotted cage must add up to its small sum, no repeats in a cage.";
  renderBoard();
};
const renderBoardBeforeCages = renderBoard;
renderBoard = function () {
  renderBoardBeforeCages();
  if (!killerMode || !killerCages.length) return;
  boardEl.querySelectorAll(".cage-sum").forEach(el => el.remove());
  const cells = boardEl.querySelectorAll(".cell");
  killerCages.forEach(cage => {
    const first = Math.min(...cage.cells);
    cage.cells.forEach(i => {
      const r = Math.floor(i / 9), c = i % 9;
      const inCage = j => cage.cells.includes(j);
      if (r === 0 || !inCage(i - 9)) cells[i].classList.add("cage-top");
      if (r === 8 || !inCage(i + 9)) cells[i].classList.add("cage-bottom");
      if (c === 0 || !inCage(i - 1)) cells[i].classList.add("cage-left");
      if (c === 8 || !inCage(i + 1)) cells[i].classList.add("cage-right");
    });
    const sum = document.createElement("span");
    sum.className = "cage-sum"; sum.textContent = cage.sum;
    cells[first].appendChild(sum);
  });
};

// STEP 23: Global Ranks via Supabase leaderboard table
async function submitScore() {
  if (!window.supabase || !SUPABASE_URL) return;
  try {
    const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    await client.from("leaderboard").upsert(
      { name: profileName, xp: stats.xp + (stats.level - 1) * 1500, level: stats.level, updated_at: new Date().toISOString() },
      { onConflict: "name" });
  } catch (e) {}
}
async function loadGlobalRanks() {
  if (!window.supabase || !SUPABASE_URL) return;
  try {
    const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await client.from("leaderboard").select("name,xp,level").order("xp", { ascending: false }).limit(10);
    if (error || !data || !data.length) return;
    const main = document.querySelector("#screen-ranks main");
    main.querySelectorAll(".global-rank").forEach(el => el.remove());
    const medals = ["🥇","🥈","🥉"];
    data.forEach((row, i) => {
      const card = document.createElement("article");
      card.className = "card rank-card global-rank" + (row.name === profileName ? " rank-you" : "");
      card.innerHTML = "<span>" + (medals[i] || (i + 1)) + "</span><div><strong></strong><p>Level " + row.level + " Solver" + (row.name === profileName ? " · You" : "") + "</p></div><b>" + row.xp.toLocaleString() + " XP</b>";
      card.querySelector("strong").textContent = row.name;
      main.appendChild(card);
    });
    const you = document.querySelector("#screen-ranks .rank-you:not(.global-rank)");
    if (you) you.style.display = "none";
  } catch (e) {}
}
const checkWinBeforeGlobal = checkWin;
checkWin = function () {
  const solved = board.every((value, index) => value === solution[index]);
  checkWinBeforeGlobal();
  if (solved) { submitScore().then(loadGlobalRanks); }
};
document.querySelectorAll('.nav-button[data-go="ranks"]').forEach(btn =>
  btn.addEventListener("click", () => { submitScore().then(loadGlobalRanks); }));
loadGlobalRanks();

// STEP 24: Ad slots (free monetization, code added after network approval)
function showAdSlot(id) {
  const slot = document.getElementById(id);
  if (slot && slot.dataset.adReady === "true") slot.style.display = "";
}
document.addEventListener("DOMContentLoaded", () => showAdSlot("ad-home"));

// STEP 25: Daily nav opens today's Daily puzzle, Play opens modes
document.querySelectorAll(".nav-button").forEach(btn => {
  if (btn.textContent.includes("Daily")) {
    btn.addEventListener("click", e => {
      e.stopImmediatePropagation();
      stopCountdown(); exitMini();
      diagonalMode = false; killerMode = false;
      startGame("daily");
      showScreen("game");
      document.querySelectorAll(".nav-button").forEach(b => b.classList.toggle("active", b === btn));
    }, true);
  }
});

// STEP 25B: Daily nav clone (removes old modes listener)
const dailyNav = document.getElementById("daily-nav");
if (dailyNav) {
  const cleanDailyNav = dailyNav.cloneNode(true);
  dailyNav.replaceWith(cleanDailyNav);
  cleanDailyNav.addEventListener("click", () => {
    stopCountdown(); exitMini();
    diagonalMode = false; killerMode = false;
    startGame("daily");
    showScreen("game");
    document.querySelectorAll(".nav-button").forEach(b => b.classList.toggle("active", b === cleanDailyNav));
  });
}

/* STEP 26: Back gesture + Duel lobby wait */
let duelWaiting = false;
const _showScreen26 = showScreen;
showScreen = function(name) {
  _showScreen26(name);
  if (history.state?.screen !== name) history.pushState({screen:name}, "", location.pathname + location.search);
};
history.replaceState({screen:"home"}, "", location.pathname + location.search);
window.addEventListener("popstate", e => {
  const name = e.state?.screen || "home";
  _showScreen26(name);
  document.querySelectorAll(".nav-button").forEach(b => b.classList.toggle("active", b.dataset.go === name));
});
const _startDuel26 = startDuel;
startDuel = function(code) {
  _startDuel26(code);
  duelWaiting = true;
  paused = true;
  const bar = duelBar();
  bar.innerHTML = `<strong>⚔️ Duel lobby · Code ${code}</strong><p>Waiting for your friend to join… Share the link, game starts when they arrive.</p><button id="duel-start-alone" class="primary-button" type="button">Start alone</button>`;
  document.getElementById("duel-start-alone").addEventListener("click", () => {
    duelWaiting = false; paused = false;
    bar.innerHTML = `<strong>🟢 Duel started</strong><p>Fastest solve wins.</p>`;
  });
};
const _enterNumber26 = enterNumber;
enterNumber = function(n) {
  if (currentMode === "duel" && duelWaiting) { setHint("Wait for your friend, Walid, or tap Start alone."); return; }
  _enterNumber26(n);
};
// When opponent joins/plays, auto-start
setInterval(() => {
  if (duelWaiting && duelOpponent) {
    duelWaiting = false; paused = false;
    const bar = duelBar();
    bar.innerHTML = `<strong>🟢 ${duelOpponent.name || "Friend"} joined. Duel started!</strong><p>Fastest solve wins.</p>`;
    setHint("Your friend joined. Go, Walid!");
  }
}, 1000);
