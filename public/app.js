const socket = io();

const username = localStorage.getItem("username");
if (!username) window.location.href = "/login";

$("#me").text(username);

let currentRoom = null;
let typingTimeout = null;

function addMessage(html) {
  $("#messages").append(`<div class="mb-1">${html}</div>`);
  $("#messages").scrollTop($("#messages")[0].scrollHeight);
}

async function loadRooms() {
  const res = await fetch("/api/rooms");
  const data = await res.json();
  $("#roomSelect").empty();
  data.rooms.forEach(r => $("#roomSelect").append(`<option value="${r}">${r}</option>`));
}

async function loadUsers() {
  const res = await fetch("/api/users");
  const data = await res.json();
  $("#userSelect").empty();
  data.users.forEach(u => {
    if (u.username !== username) $("#userSelect").append(`<option value="${u.username}">${u.username}</option>`);
  });
}

async function loadRoomHistory(room) {
  const res = await fetch(`/api/room-messages?room=${encodeURIComponent(room)}`);
  const data = await res.json();
  $("#messages").empty();
  data.messages.forEach(m => addMessage(`<b>${m.from_user}</b>: ${m.message} <span class="text-muted small">(${m.date_sent})</span>`));
}

$("#btnLogout").on("click", () => {
  localStorage.removeItem("username");
  window.location.href = "/login";
});

$("#btnJoin").on("click", async () => {
  const room = $("#roomSelect").val();
  if (!room) return;

  // leave old room first
  if (currentRoom) socket.emit("leaveRoom", { username, room: currentRoom });

  currentRoom = room;
  $("#currentRoom").text(room);

  socket.emit("joinRoom", { username, room });

  await loadRoomHistory(room);
  addMessage(`<i class="text-muted">You joined ${room}</i>`);
});

$("#btnLeave").on("click", () => {
  if (!currentRoom) return;
  socket.emit("leaveRoom", { username, room: currentRoom });
  addMessage(`<i class="text-muted">You left ${currentRoom}</i>`);
  currentRoom = null;
  $("#currentRoom").text("None");
});

$("#btnSend").on("click", () => {
  const text = $("#msgInput").val().trim();
  if (!text) return;
  if (!currentRoom) return addMessage(`<span class="text-danger">Join a room first.</span>`);

  socket.emit("groupMessage", { from_user: username, room: currentRoom, message: text });
  $("#msgInput").val("");
  socket.emit("typing", { room: currentRoom, username, isTyping: false });
});

$("#btnSendPM").on("click", () => {
  const to_user = $("#userSelect").val();
  const message = $("#pmInput").val().trim();
  if (!to_user || !message) return;

  socket.emit("privateMessage", { from_user: username, to_user, message });
  $("#pmInput").val("");
});

// typing indicator (group)
$("#msgInput").on("input", () => {
  if (!currentRoom) return;

  socket.emit("typing", { room: currentRoom, username, isTyping: true });

  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    socket.emit("typing", { room: currentRoom, username, isTyping: false });
  }, 800);
});

// socket listeners
socket.on("system", (data) => {
  if (currentRoom) addMessage(`<i class="text-muted">${data.message}</i>`);
});

socket.on("typing", ({ username: who, isTyping }) => {
  if (!currentRoom) return;
  if (!isTyping) return $("#typing").text("");
  $("#typing").text(`${who} is typing...`);
});

socket.on("groupMessage", (m) => {
  if (m.room !== currentRoom) return; // only show if in same room
  addMessage(`<b>${m.from_user}</b>: ${m.message} <span class="text-muted small">(${m.date_sent})</span>`);
});

socket.on("privateMessage", (m) => {
  // show only if you are involved
  if (m.from_user !== username && m.to_user !== username) return;
  addMessage(`<span class="badge text-bg-dark">PM</span> <b>${m.from_user}</b> → <b>${m.to_user}</b>: ${m.message} <span class="text-muted small">(${m.date_sent})</span>`);
});

(async function init() {
  await loadRooms();
  await loadUsers();
})();