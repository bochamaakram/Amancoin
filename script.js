// API Base URL - Update this to your server URL
const API_BASE = "http://localhost:3000/api";

// Global state
let currentUser = null;

// DOM Elements (same as before)
const authSection = document.getElementById("auth-section");
const mainApp = document.getElementById("main-app");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("login-btn");
const registerBtn = document.getElementById("register-btn");
const authMessage = document.getElementById("auth-message");
const displayUsername = document.getElementById("display-username");
const pointsDisplay = document.getElementById("points");
const waterSavedDisplay = document.getElementById("water-saved");
const userSharesDisplay = document.getElementById("user-shares");
const ownershipPercentage = document.getElementById("ownership-percentage");
const logoutBtn = document.getElementById("logout-btn");
const waterUsageInput = document.getElementById("water-usage");
const submitUsageBtn = document.getElementById("submit-usage");
const totalSharesDisplay = document.getElementById("total-shares");
const availableSharesDisplay = document.getElementById("available-shares");
const sharePriceDisplay = document.getElementById("share-price");
const nextHarvestDisplay = document.getElementById("next-harvest");
const sharesToBuyInput = document.getElementById("shares-to-buy");
const sharesCostDisplay = document.getElementById("shares-cost");
const buySharesBtn = document.getElementById("buy-shares");
const investorsList = document.getElementById("investors-list");
const harvestBtn = document.getElementById("harvest-btn");
const harvestResult = document.getElementById("harvest-result");
const usageHistoryList = document.getElementById("usage-history-list");

// Event Listeners
loginBtn.addEventListener("click", handleLogin);
registerBtn.addEventListener("click", handleRegister);
logoutBtn.addEventListener("click", handleLogout);
submitUsageBtn.addEventListener("click", handleWaterUsage);
buySharesBtn.addEventListener("click", handleBuyShares);
harvestBtn.addEventListener("click", handleHarvest);
sharesToBuyInput.addEventListener("input", updateSharesCost);

// API Functions
async function apiCall(endpoint, method = "GET", data = null) {
  try {
    const options = {
      method,
      headers: {
        "Content-Type": "application/json",
      },
    };

    if (data && method !== "GET") {
      options.body = JSON.stringify(data);
    }

    const response = await fetch(`${API_BASE}${endpoint}`, options);
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "API request failed");
    }

    return result;
  } catch (error) {
    console.error("API call failed:", error);
    throw error;
  }
}

// Authentication handlers
async function handleLogin() {
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    showAuthMessage("Please enter both username and password");
    return;
  }

  try {
    const result = await apiCall("/login", "POST", { username, password });
    currentUser = result.user;
    localStorage.setItem("currentUser", JSON.stringify(currentUser));
    loadAppData();
    showMainApp();
    clearAuthForm();
    showAuthMessage("Login successful!", "success");
  } catch (error) {
    showAuthMessage(error.message);
  }
}

async function handleRegister() {
  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    showAuthMessage("Please enter both username and password");
    return;
  }

  if (username.length < 3) {
    showAuthMessage("Username must be at least 3 characters long");
    return;
  }

  if (password.length < 6) {
    showAuthMessage("Password must be at least 6 characters long");
    return;
  }

  try {
    const result = await apiCall("/register", "POST", { username, password });
    showAuthMessage("Registration successful! Please login.", "success");
    clearAuthForm();
  } catch (error) {
    showAuthMessage(error.message);
  }
}

// Water usage handler
async function handleWaterUsage() {
  const monthlyUsage = parseInt(waterUsageInput.value);

  if (isNaN(monthlyUsage) || monthlyUsage < 0) {
    alert("Please enter a valid water usage amount");
    return;
  }

  try {
    const result = await apiCall("/log-water", "POST", {
      userId: currentUser.id,
      monthlyUsage,
    });

    // Update current user data
    currentUser.points = result.newPoints;
    currentUser.totalWaterSaved = result.totalWaterSaved;

    // Update UI
    updateUserDisplay();
    waterUsageInput.value = "";
    loadWaterHistory();

    const message =
      result.pointsEarned >= 0
        ? `Great job! You saved ${result.waterSaved} liters and earned ${result.pointsEarned} points!`
        : `You used ${
            monthlyUsage - 4500
          } liters more than average. You lost ${Math.abs(
            result.pointsEarned
          )} points.`;

    alert(message);
  } catch (error) {
    alert(error.message);
  }
}

// Investment handlers
async function handleBuyShares() {
  const sharesToBuy = parseInt(sharesToBuyInput.value);

  if (isNaN(sharesToBuy) || sharesToBuy <= 0) {
    alert("Please enter a valid number of shares");
    return;
  }

  try {
    const result = await apiCall("/buy-shares", "POST", {
      userId: currentUser.id,
      sharesToBuy,
    });

    // Update current user data
    currentUser.points = result.newPoints;
    currentUser.shares = result.totalShares;

    // Update UI
    updateUserDisplay();
    loadFarmStatus();
    loadInvestors();

    sharesToBuyInput.value = "";
    updateSharesCost();

    alert(
      `Successfully purchased ${result.sharesBought} shares! You now own ${result.percentageOwned}% of the farm.`
    );
  } catch (error) {
    alert(error.message);
  }
}

async function handleHarvest() {
  try {
    const result = await apiCall("/harvest", "POST", {});

    // Reload data
    loadFarmStatus();
    loadUserData();
    loadInvestors();

    // Show harvest results
    let harvestHTML = `
            <h4>🎉 Harvest Completed!</h4>
            <p><strong>Total Profit:</strong> ${result.totalProfit} points</p>
            <p><strong>Next Harvest:</strong> ${new Date(
              result.nextHarvest
            ).toLocaleDateString()}</p>
            <p><strong>New Share Price:</strong> ${
              result.newSharePrice
            } points</p>
        `;

    // Find user's profit
    const userProfit = result.distributionResults.find(
      (inv) => inv.username === currentUser.username
    );
    if (userProfit) {
      harvestHTML += `<p><strong>Your Profit:</strong> ${userProfit.profit} points</p>`;
    }

    harvestResult.innerHTML = harvestHTML;
  } catch (error) {
    if (error.message.includes("Harvest not available yet")) {
      const result = JSON.parse(error.message);
      harvestResult.innerHTML = `
                <p>Next harvest available on: ${new Date(
                  result.nextHarvest
                ).toLocaleDateString()}</p>
            `;
    } else {
      harvestResult.innerHTML = `<p>${error.message}</p>`;
    }
  }
}

// Data loading functions
async function loadAppData() {
  await loadUserData();
  await loadFarmStatus();
  await loadInvestors();
  await loadWaterHistory();
}

async function loadUserData() {
  try {
    const user = await apiCall(`/user/${currentUser.id}`);
    currentUser = { ...currentUser, ...user };
    updateUserDisplay();
  } catch (error) {
    console.error("Failed to load user data:", error);
  }
}

async function loadFarmStatus() {
  try {
    const farm = await apiCall("/farm-status");
    updateFarmDisplay(farm);
  } catch (error) {
    console.error("Failed to load farm status:", error);
  }
}

async function loadInvestors() {
  try {
    const investors = await apiCall("/investors");
    updateInvestorsDisplay(investors);
  } catch (error) {
    console.error("Failed to load investors:", error);
  }
}

async function loadWaterHistory() {
  try {
    const logs = await apiCall(`/water-logs/${currentUser.id}`);
    updateWaterHistoryDisplay(logs);
  } catch (error) {
    console.error("Failed to load water history:", error);
  }
}

// UI Update functions (same as before)
function updateSharesCost() {
  const sharesToBuy = parseInt(sharesToBuyInput.value) || 0;
  // This will be updated when farm status loads
  const sharePrice = parseInt(sharePriceDisplay.textContent) || 10;
  const totalCost = sharesToBuy * sharePrice;
  sharesCostDisplay.textContent = totalCost;
}

function updateUserDisplay() {
  displayUsername.textContent = currentUser.username;
  pointsDisplay.textContent = currentUser.points;
  waterSavedDisplay.textContent = `${currentUser.totalWaterSaved} liters`;
  userSharesDisplay.textContent = currentUser.shares;

  // Calculate ownership percentage
  const totalShares =
    parseInt(totalSharesDisplay.textContent.replace(",", "")) || 10000;
  const percentage = ((currentUser.shares / totalShares) * 100).toFixed(2);
  ownershipPercentage.textContent = `${percentage}%`;
}

function updateFarmDisplay(farm) {
  totalSharesDisplay.textContent = farm.totalShares.toLocaleString();
  availableSharesDisplay.textContent = farm.availableShares.toLocaleString();
  sharePriceDisplay.textContent = farm.sharePrice;
  nextHarvestDisplay.textContent = new Date(
    farm.nextHarvest
  ).toLocaleDateString();
}

function updateInvestorsDisplay(investors) {
  investorsList.innerHTML = "";

  if (investors.length === 0) {
    investorsList.innerHTML =
      "<p>No investors yet. Be the first to buy shares!</p>";
    return;
  }

  investors.forEach((investor) => {
    const investorItem = document.createElement("div");
    investorItem.className = "investor-item";
    investorItem.innerHTML = `
            <div class="investor-name">${investor.username}</div>
            <div class="investor-shares">${investor.shares} shares</div>
            <div class="investor-percentage">${investor.percentage}%</div>
        `;
    investorsList.appendChild(investorItem);
  });
}

function updateWaterHistoryDisplay(logs) {
  usageHistoryList.innerHTML = "";

  if (logs.length === 0) {
    usageHistoryList.innerHTML = "<p>No water usage history yet.</p>";
    return;
  }

  logs.forEach((log) => {
    const logItem = document.createElement("div");
    logItem.className = `log-item ${log.pointsEarned < 0 ? "negative" : ""}`;

    const pointsClass = log.pointsEarned >= 0 ? "positive" : "negative";
    const pointsSign = log.pointsEarned >= 0 ? "+" : "";

    logItem.innerHTML = `
            <div class="log-date">${log.month} ${log.year}</div>
            <div class="log-details">
                <span>Usage: ${log.monthlyUsage}L</span>
                <span>Saved: ${log.waterSaved}L</span>
                <span class="${pointsClass}">${pointsSign}${log.pointsEarned} points</span>
            </div>
        `;

    usageHistoryList.appendChild(logItem);
  });
}

// UI State management (same as before)
function showAuthSection() {
  authSection.style.display = "block";
  mainApp.style.display = "none";
}

function showMainApp() {
  authSection.style.display = "none";
  mainApp.style.display = "block";
}

function clearAuthForm() {
  usernameInput.value = "";
  passwordInput.value = "";
  authMessage.textContent = "";
}

function showAuthMessage(message, type = "error") {
  authMessage.textContent = message;
  authMessage.style.color = type === "success" ? "#27ae60" : "#e74c3c";
}

function handleLogout() {
  currentUser = null;
  localStorage.removeItem("currentUser");
  showAuthSection();
}

// Initialize app
function init() {
  const savedUser = localStorage.getItem("currentUser");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    loadAppData();
    showMainApp();
  }
}

document.addEventListener("DOMContentLoaded", init);
