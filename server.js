require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { Server } = require("socket.io");

const User = require("./models/User");
const GroupMessage = require("./models/GroupMessage");
const PrivateMessage = require("./models/PrivateMessage");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/public", express.static(path.join(__dirname, "public")));

const ROOMS = ["devops", "cloud computing", "covid19", "sports", "nodeJS"];

// Pages
app.get("/", (req, res) => res.redirect("/login"));
app.get("/signup", (req, res) => res.sendFile(path.join(__dirname, "view/signup.html")));
app.get("/login", (req, res) => res.sendFile(path.join(__dirname, "view/login.html")));
app.get("/chat", (req, res) => res.sendFile(path.join(__dirname, "view/chat.html")));

// API: signup
app.post("/api/signup", async (req, res) => {
  try {
    const { username, firstname, lastname, password } = req.body;
    if (!username || !firstname || !lastname || !password) {
      return res.status(400).json({ ok: false, message: "All fields required." });
    }

    const existing = await User.findOne({ username });
    if (existing) return res.status(409).json({ ok: false, message: "Username already exists." });

    const hashed = await bcrypt.hash(password, 10);
    await User.create({ username, firstname, lastname, password: hashed });

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, message: "Signup error." });
  }
});

// API: login
app.post("/api/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ ok: false, message: "Invalid login." });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ ok: false, message: "Invalid login." });

    // simplest “session”: client stores username in localStorage
    res.json({ ok: true, username: user.username, rooms: ROOMS });
  } catch (e) {
    res.status(500).json({ ok: false, message: "Login error." });
  }
});

// API: get rooms
app.get("/api/rooms", (req, res) => res.json({ rooms: ROOMS }));

// API: get room history
app.get("/api/room-messages", async (req, res) => {
  const { room } = req.query;
  const msgs = await GroupMessage.find({ room }).sort({ _id: 1 }).limit(50);
  res.json({ messages: msgs });
});

// API: get users list (for private message dropdown)
app.get("/api/users", async (req, res) => {
  const users = await User.find({}, { username: 1, _id: 0 }).sort({ username: 1 });
  res.json({ users });
});

// Socket.io
io.on("connection", (socket) => {
  socket.on("joinRoom", async ({ username, room }) => {
    socket.data.username = username;
    socket.data.room = room;

    socket.join(room);
    socket.to(room).emit("system", { message: `${username} joined ${room}` });
  });

  socket.on("leaveRoom", ({ username, room }) => {
    socket.leave(room);
    socket.to(room).emit("system", { message: `${username} left ${room}` });
  });

  socket.on("typing", ({ room, username, isTyping }) => {
    socket.to(room).emit("typing", { username, isTyping });
  });

  socket.on("groupMessage", async ({ from_user, room, message }) => {
    const saved = await GroupMessage.create({ from_user, room, message });
    io.to(room).emit("groupMessage", saved);
  });

  socket.on("privateMessage", async ({ from_user, to_user, message }) => {
    const saved = await PrivateMessage.create({ from_user, to_user, message });

    // In this simple version, we broadcast private messages to everyone,
    // but the UI only displays it if you're sender or receiver.
    io.emit("privateMessage", saved);
  });
});

async function start() {
  await mongoose.connect(process.env.MONGO_URI);
  server.listen(process.env.PORT || 3000, () => {
    console.log("Server running on port", process.env.PORT || 3000);
  });
}

start();