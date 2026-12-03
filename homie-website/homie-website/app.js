window.currentUser = null;

auth.onAuthStateChanged((user) => {
  if (!user) {
    window.location.href = "index.html";
    return;
  }
  window.currentUser = { uid: user.uid, displayName: user.displayName || "Homie" };
  startPresenceHeartbeat();
  listenToMembers();
  listenToMessages();
});

document.getElementById("signout-btn").addEventListener("click", () => {
  auth.signOut().then(() => (window.location.href = "index.html"));
});

// ---------- Presence (simple heartbeat, no extra Firebase product needed) ----------
function startPresenceHeartbeat() {
  const ref = db.collection("users").doc(window.currentUser.uid);
  const beat = () =>
    ref.set(
      {
        displayName: window.currentUser.displayName,
        lastActive: firebase.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  beat();
  setInterval(beat, 15000);
}

const AVATAR_COLORS = ["#7F77DD", "#D85A30", "#5DCAA5", "#D4537E", "#378ADD", "#EF9F27"];
function colorFor(uid) {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = uid.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function listenToMembers() {
  db.collection("users").onSnapshot((snap) => {
    const list = document.getElementById("members-list");
    list.innerHTML = "";
    const now = Date.now();
    const online = [];
    const offline = [];

    snap.forEach((doc) => {
      const data = doc.data();
      const lastActive = data.lastActive ? data.lastActive.toMillis() : 0;
      const isOnline = now - lastActive < 35000;
      (isOnline ? online : offline).push({ id: doc.id, ...data });
    });

    function renderRow(m, isOnline) {
      const row = document.createElement("div");
      row.className = "member-row" + (isOnline ? "" : " offline");
      row.innerHTML = `
        <div class="avatar" style="background:${colorFor(m.id)}">
          ${(m.displayName || "?").slice(0, 1).toUpperCase()}
          <div class="dot ${isOnline ? "online" : ""}"></div>
        </div>
        <div>
          <div class="member-name">${m.displayName || "Homie"}</div>
          <div class="member-status">${isOnline ? "Online" : "Offline"}</div>
        </div>`;
      list.appendChild(row);
    }

    if (online.length) {
      const label = document.createElement("div");
      label.className = "section-label";
      label.textContent = `Online — ${online.length}`;
      list.appendChild(label);
      online.forEach((m) => renderRow(m, true));
    }
    if (offline.length) {
      const label = document.createElement("div");
      label.className = "section-label";
      label.textContent = `Offline — ${offline.length}`;
      list.appendChild(label);
      offline.forEach((m) => renderRow(m, false));
    }

    document.getElementById("member-count-sub").textContent = `${online.length} online`;
  });
}

// ---------- Chat ----------
function listenToMessages() {
  db.collection("messages")
    .orderBy("createdAt", "asc")
    .limitToLast(100)
    .onSnapshot((snap) => {
      const box = document.getElementById("messages");
      box.innerHTML = "";
      snap.forEach((doc) => {
        const m = doc.data();
        const mine = m.uid === window.currentUser.uid;
        const time = m.createdAt
          ? m.createdAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          : "";

        let bodyHtml = "";
        if (m.fileURL) {
          if (m.fileType === "image") {
            bodyHtml = `<a href="${m.fileURL}" target="_blank" rel="noopener"><img src="${m.fileURL}" class="chat-image" /></a>`;
          } else {
            bodyHtml = `
              <a href="${m.fileURL}" target="_blank" rel="noopener" class="file-chip">
                <span class="file-chip-icon">📄</span>
                <span class="file-chip-name">${m.fileName || "File"}</span>
              </a>`;
          }
        } else {
          bodyHtml = `<div class="text"></div>`;
        }

        const row = document.createElement("div");
        row.className = "msg-row" + (mine ? " mine" : "");
        row.innerHTML = `
          <div class="bubble">
            ${mine ? "" : `<div class="who" style="color:${colorFor(m.uid)}">${m.displayName}</div>`}
            ${bodyHtml}
            <div class="time">${time}</div>
          </div>`;
        if (!m.fileURL) row.querySelector(".text").textContent = m.text;
        box.appendChild(row);
      });
      box.scrollTop = box.scrollHeight;
    });
}

function sendMessage() {
  const input = document.getElementById("msg-input");
  const text = input.value.trim();
  if (!text) return;
  db.collection("messages").add({
    text,
    uid: window.currentUser.uid,
    displayName: window.currentUser.displayName,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  input.value = "";
}

document.getElementById("send-btn").addEventListener("click", sendMessage);
document.getElementById("msg-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendMessage();
});

// ---------- File sharing (via Cloudinary, no backend needed) ----------
document.getElementById("attach-btn").addEventListener("click", () => {
  document.getElementById("file-input").click();
});

document.getElementById("file-input").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = ""; // reset so picking the same file again still fires 'change'

  const attachBtn = document.getElementById("attach-btn");
  const original = attachBtn.textContent;
  attachBtn.textContent = "⏳";

  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`,
      { method: "POST", body: formData }
    );
    const data = await res.json();

    if (!res.ok) throw new Error(data.error ? data.error.message : "Upload failed");

    db.collection("messages").add({
      fileURL: data.secure_url,
      fileName: file.name,
      fileType: data.resource_type === "image" ? "image" : "other",
      uid: window.currentUser.uid,
      displayName: window.currentUser.displayName,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    alert("Couldn't send that file: " + err.message);
  } finally {
    attachBtn.textContent = original;
  }
});

// ---------- Invite friends ----------
document.getElementById("invite-btn").addEventListener("click", inviteFriends);

async function inviteFriends() {
  const link = window.location.origin + window.location.pathname.replace("app.html", "index.html");
  const shareText = `Join me on HOMIE — ${link}`;

  // Best option: the phone's own native share sheet (WhatsApp, Messages, Mail, etc.)
  if (navigator.share) {
    try {
      await navigator.share({ title: "Join HOMIE", text: "Join me on HOMIE", url: link });
      return;
    } catch (e) {
      return; // user closed the share sheet
    }
  }

  // Fallback for desktop browsers without a share sheet: copy the link
  try {
    await navigator.clipboard.writeText(shareText);
    alert("Invite link copied — paste it into any app to send it.");
  } catch (e) {
    prompt("Copy this link to invite a friend:", link);
  }
}
