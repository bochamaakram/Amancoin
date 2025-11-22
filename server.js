const http = require("http");
const { MongoClient, ObjectId } = require("mongodb");
const url = require("url");
const querystring = require("querystring");

const MONGODB_URI = "mongodb://localhost:27017";
const DB_NAME = "water_conservation";
const PORT = 3000;

let db;

async function connectDB() {
  try {
    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    db = client.db(DB_NAME);
    console.log("Connected to MongoDB");

    // Create collections if they don't exist
    await db.collection("users").createIndex({ username: 1 }, { unique: true });
    await db
      .collection("waterLogs")
      .createIndex({ userId: 1, month: 1, year: 1 }, { unique: true });
  } catch (error) {
    console.error("MongoDB connection error:", error);
  }
}

const server = http.createServer(async (req, res) => {
  // Enable CORS
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, DELETE, OPTIONS"
  );
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(200);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;

  try {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });

      req.on("end", async () => {
        const data = JSON.parse(body);

        if (pathname === "/api/register") {
          await handleRegister(res, data);
        } else if (pathname === "/api/login") {
          await handleLogin(res, data);
        } else if (pathname === "/api/log-water") {
          await handleLogWater(res, data);
        } else if (pathname === "/api/buy-shares") {
          await handleBuyShares(res, data);
        } else if (pathname === "/api/harvest") {
          await handleHarvest(res, data);
        } else {
          res.writeHead(404);
          res.end(JSON.stringify({ error: "Endpoint not found" }));
        }
      });
    } else if (req.method === "GET") {
      if (pathname === "/api/farm-status") {
        await handleGetFarmStatus(res);
      } else if (pathname === "/api/investors") {
        await handleGetInvestors(res);
      } else if (pathname.startsWith("/api/water-logs/")) {
        const userId = pathname.split("/")[3];
        await handleGetWaterLogs(res, userId);
      } else if (pathname.startsWith("/api/user/")) {
        const userId = pathname.split("/")[3];
        await handleGetUser(res, userId);
      } else {
        // Serve static files
        serveStaticFile(req, res);
      }
    } else {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "Method not allowed" }));
    }
  } catch (error) {
    console.error("Server error:", error);
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

async function handleRegister(res, data) {
  const { username, password } = data;

  if (!username || !password) {
    res.writeHead(400);
    res.end(JSON.stringify({ error: "Username and password required" }));
    return;
  }

  try {
    const existingUser = await db.collection("users").findOne({ username });
    if (existingUser) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: "Username already exists" }));
      return;
    }

    const user = {
      username,
      password, // In production, hash this!
      points: 0,
      totalWaterSaved: 0,
      shares: 0,
      totalInvestment: 0,
      createdAt: new Date(),
    };

    const result = await db.collection("users").insertOne(user);

    res.writeHead(201);
    res.end(
      JSON.stringify({
        message: "User created successfully",
        user: {
          id: result.insertedId,
          username: user.username,
          points: user.points,
        },
      })
    );
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Registration failed" }));
  }
}

async function handleLogin(res, data) {
  const { username, password } = data;

  try {
    const user = await db.collection("users").findOne({ username, password });
    if (!user) {
      res.writeHead(401);
      res.end(JSON.stringify({ error: "Invalid credentials" }));
      return;
    }

    res.writeHead(200);
    res.end(
      JSON.stringify({
        message: "Login successful",
        user: {
          id: user._id,
          username: user.username,
          points: user.points,
          shares: user.shares,
          totalWaterSaved: user.totalWaterSaved,
        },
      })
    );
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Login failed" }));
  }
}

async function handleLogWater(res, data) {
  const { userId, monthlyUsage } = data;

  try {
    const user = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });
    if (!user) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "User not found" }));
      return;
    }

    const currentDate = new Date();
    const month = currentDate.toLocaleString("default", { month: "long" });
    const year = currentDate.getFullYear();

    // Check for existing log
    const existingLog = await db.collection("waterLogs").findOne({
      userId: new ObjectId(userId),
      month,
      year,
    });

    if (existingLog) {
      res.writeHead(400);
      res.end(
        JSON.stringify({ error: "Water usage already logged for this month" })
      );
      return;
    }

    // Calculate points
    const averageMonthlyUsage = 4500;
    let pointsEarned = 0;
    let waterSaved = 0;

    if (monthlyUsage < averageMonthlyUsage) {
      waterSaved = averageMonthlyUsage - monthlyUsage;
      pointsEarned = Math.floor(waterSaved / 10);
    } else {
      waterSaved = 0;
      pointsEarned = -Math.floor((monthlyUsage - averageMonthlyUsage) / 20);
    }

    // Update user
    await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      {
        $inc: {
          points: pointsEarned,
          totalWaterSaved: waterSaved,
        },
      }
    );

    // Create water log
    const waterLog = {
      userId: new ObjectId(userId),
      monthlyUsage,
      pointsEarned,
      waterSaved,
      month,
      year,
      date: new Date(),
    };

    await db.collection("waterLogs").insertOne(waterLog);

    // Get updated user
    const updatedUser = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });

    res.writeHead(200);
    res.end(
      JSON.stringify({
        message: "Water usage logged successfully",
        pointsEarned,
        waterSaved,
        newPoints: updatedUser.points,
        totalWaterSaved: updatedUser.totalWaterSaved,
      })
    );
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to log water usage" }));
  }
}

async function handleBuyShares(res, data) {
  const { userId, sharesToBuy } = data;

  try {
    // Get or create farm
    let farm = await db.collection("farms").findOne({});
    if (!farm) {
      farm = {
        totalShares: 10000,
        availableShares: 10000,
        sharePrice: 10,
        totalValue: 100000,
        lastHarvest: new Date(),
        nextHarvest: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        harvestHistory: [],
      };
      await db.collection("farms").insertOne(farm);
    }

    const user = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });
    if (!user) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "User not found" }));
      return;
    }

    const totalCost = sharesToBuy * farm.sharePrice;

    if (sharesToBuy > farm.availableShares) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: "Not enough shares available" }));
      return;
    }

    if (user.points < totalCost) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: "Not enough points" }));
      return;
    }

    // Update user
    await db.collection("users").updateOne(
      { _id: new ObjectId(userId) },
      {
        $inc: {
          points: -totalCost,
          shares: sharesToBuy,
          totalInvestment: totalCost,
        },
      }
    );

    // Update farm
    await db
      .collection("farms")
      .updateOne({}, { $inc: { availableShares: -sharesToBuy } });

    // Update or create investment
    await db.collection("investments").updateOne(
      { userId: new ObjectId(userId) },
      {
        $set: { username: user.username },
        $inc: { shares: sharesToBuy },
      },
      { upsert: true }
    );

    const updatedUser = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });
    const percentage = ((updatedUser.shares / farm.totalShares) * 100).toFixed(
      2
    );

    res.writeHead(200);
    res.end(
      JSON.stringify({
        message: "Shares purchased successfully",
        sharesBought: sharesToBuy,
        totalCost,
        newPoints: updatedUser.points,
        totalShares: updatedUser.shares,
        percentageOwned: percentage,
      })
    );
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to buy shares" }));
  }
}

async function handleHarvest(res, data) {
  try {
    let farm = await db.collection("farms").findOne({});
    if (!farm) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "Farm not found" }));
      return;
    }

    const now = new Date();
    if (now < farm.nextHarvest) {
      res.writeHead(400);
      res.end(
        JSON.stringify({
          error: "Harvest not available yet",
          nextHarvest: farm.nextHarvest,
        })
      );
      return;
    }

    // Calculate profit
    const profitPercentage = 0.05 + Math.random() * 0.15;
    const totalProfit = Math.floor(farm.totalValue * profitPercentage);

    // Get all investments
    const investments = await db.collection("investments").find().toArray();
    const totalPurchasedShares = farm.totalShares - farm.availableShares;

    if (totalPurchasedShares === 0) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: "No shares have been purchased" }));
      return;
    }

    // Distribute profits
    const distributionResults = [];
    for (const investment of investments) {
      const profitShare = Math.floor(
        (investment.shares / totalPurchasedShares) * totalProfit
      );

      await db
        .collection("users")
        .updateOne(
          { _id: investment.userId },
          { $inc: { points: profitShare } }
        );

      distributionResults.push({
        username: investment.username,
        shares: investment.shares,
        profit: profitShare,
      });
    }

    // Update farm
    const newSharePrice = Math.max(
      5,
      Math.floor(farm.sharePrice * (0.8 + Math.random() * 0.4))
    );
    const nextHarvest = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    await db.collection("farms").updateOne(
      {},
      {
        $set: {
          lastHarvest: now,
          nextHarvest: nextHarvest,
          sharePrice: newSharePrice,
          totalValue: newSharePrice * farm.totalShares,
        },
        $push: {
          harvestHistory: {
            date: now,
            totalProfit,
            distributedProfit: distributionResults.reduce(
              (sum, inv) => sum + inv.profit,
              0
            ),
          },
        },
      }
    );

    res.writeHead(200);
    res.end(
      JSON.stringify({
        message: "Harvest completed successfully",
        totalProfit,
        distributionResults,
        nextHarvest,
        newSharePrice,
      })
    );
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Harvest failed" }));
  }
}

async function handleGetFarmStatus(res) {
  try {
    let farm = await db.collection("farms").findOne({});
    if (!farm) {
      // Create default farm
      farm = {
        totalShares: 10000,
        availableShares: 10000,
        sharePrice: 10,
        totalValue: 100000,
        lastHarvest: new Date(),
        nextHarvest: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        harvestHistory: [],
      };
      await db.collection("farms").insertOne(farm);
    }

    res.writeHead(200);
    res.end(JSON.stringify(farm));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to get farm status" }));
  }
}

async function handleGetInvestors(res) {
  try {
    const investments = await db
      .collection("investments")
      .find()
      .sort({ shares: -1 })
      .toArray();

    const farm = (await db.collection("farms").findOne({})) || {
      totalShares: 10000,
    };

    const investors = investments.map((inv) => ({
      ...inv,
      percentage: ((inv.shares / farm.totalShares) * 100).toFixed(2),
    }));

    res.writeHead(200);
    res.end(JSON.stringify(investors));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to get investors" }));
  }
}

async function handleGetWaterLogs(res, userId) {
  try {
    const logs = await db
      .collection("waterLogs")
      .find({ userId: new ObjectId(userId) })
      .sort({ date: -1 })
      .limit(12)
      .toArray();

    res.writeHead(200);
    res.end(JSON.stringify(logs));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to get water logs" }));
  }
}

async function handleGetUser(res, userId) {
  try {
    const user = await db
      .collection("users")
      .findOne({ _id: new ObjectId(userId) });
    if (!user) {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "User not found" }));
      return;
    }

    // Remove password from response
    const { password, ...userWithoutPassword } = user;
    res.writeHead(200);
    res.end(JSON.stringify(userWithoutPassword));
  } catch (error) {
    res.writeHead(500);
    res.end(JSON.stringify({ error: "Failed to get user" }));
  }
}

function serveStaticFile(req, res) {
  // This would serve your HTML, CSS, and JS files
  // For simplicity, we'll just return a message
  res.writeHead(200);
  res.end(JSON.stringify({ message: "Water Conservation API is running" }));
}

// Start server
connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
});
