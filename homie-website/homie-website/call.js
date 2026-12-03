// ---------- Real voice/video calls over WebRTC, signaled through Firestore ----------

const rtcConfig = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

let localStream = null;
let screenStream = null;
let micOn = true;
let camOn = true;
let sharing = false;
let facingMode = "user"; // "user" = front camera, "environment" = back camera
let callVolume = 1;
let audioCtx = null;
const speakingDetectors = {}; // uid -> { raf }
let inCall = false;
const peerConnections = {}; // otherUid -> RTCPeerConnection
const unsubscribers = {}; // otherUid -> unsubscribe function
const seenIce = {}; // pairId -> Set of candidate strings already applied

const callRoomRef = () => db.collection("callRoom").doc("main");
const pairId = (a, b) => [a, b].sort().join("_");

function iAmCaller(otherUid) {
  return window.currentUser.uid < otherUid;
}

async function getMedia(video) {
  return navigator.mediaDevices.getUserMedia({
    audio: true,
    video: video ? { facingMode: "user" } : false,
  });
}

function startSpeakingDetector(uid, stream) {
  if (!stream.getAudioTracks().length || speakingDetectors[uid]) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.frequencyBinCount);
  const entry = { raf: null };
  speakingDetectors[uid] = entry;

  function tick() {
    analyser.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;
    const tile = document.getElementById("tile-" + uid);
    if (tile) tile.classList.toggle("speaking", avg > 14);
    entry.raf = requestAnimationFrame(tick);
  }
  tick();
}

function stopSpeakingDetector(uid) {
  if (speakingDetectors[uid]) {
    cancelAnimationFrame(speakingDetectors[uid].raf);
    delete speakingDetectors[uid];
  }
  const tile = document.getElementById("tile-" + uid);
  if (tile) tile.classList.remove("speaking");
}

function addVideoTile(uid, label, stream, isSelf) {
  let tile = document.getElementById("tile-" + uid);
  if (!tile) {
    tile = document.createElement("div");
    tile.className = "video-tile";
    tile.id = "tile-" + uid;
    tile.innerHTML = `<video autoplay playsinline ${isSelf ? "muted" : ""}></video><div class="label"></div><button class="tap-unmute hidden">🔇 Tap for sound</button>`;
    document.getElementById("video-grid").appendChild(tile);
  }
  const videoEl = tile.querySelector("video");
  videoEl.srcObject = stream;
  if (!isSelf) videoEl.volume = callVolume;
  tile.querySelector(".label").textContent = label;

  // Some browsers block audio autoplay for elements created after the initial
  // page load, even after a user gesture started the call. If that happens,
  // show a small "tap for sound" button that unblocks it with one click.
  const playPromise = videoEl.play();
  if (playPromise && playPromise.catch) {
    playPromise.catch(() => {
      const btn = tile.querySelector(".tap-unmute");
      if (btn) {
        btn.classList.remove("hidden");
        btn.addEventListener("click", () => {
          videoEl.play();
          btn.classList.add("hidden");
        });
      }
    });
  }
}

document.getElementById("call-volume").addEventListener("input", (e) => {
  callVolume = e.target.value / 100;
  document.querySelectorAll(".video-tile video").forEach((el) => {
    if (!el.muted) el.volume = callVolume;
  });
});

function removeVideoTile(uid) {
  const tile = document.getElementById("tile-" + uid);
  if (tile) tile.remove();
}

async function startCall(withVideo) {
  if (!window.currentUser) return alert("Still loading, try again in a second.");
  inCall = true;
  camOn = withVideo;
  document.getElementById("call-overlay").classList.add("active");
  document.getElementById("call-status").textContent = "Connecting…";

  localStream = await getMedia(withVideo);
  addVideoTile(window.currentUser.uid, "You", localStream, true);
  startSpeakingDetector(window.currentUser.uid, localStream);

  await callRoomRef().set(
    {
      activeUsers: firebase.firestore.FieldValue.arrayUnion(window.currentUser.uid),
      type: withVideo ? "video" : "voice",
    },
    { merge: true }
  );

  callRoomRef().onSnapshot((doc) => {
    const users = (doc.data() && doc.data().activeUsers) || [];
    document.getElementById("call-status").textContent = `In call · ${users.length} connected`;
    document.getElementById("mini-call-text").textContent = `📞 ${users.length} connected`;
    users.forEach((uid) => {
      if (uid !== window.currentUser.uid && !peerConnections[uid]) {
        connectToPeer(uid);
      }
    });
    // Remove tiles/connections for people who left
    Object.keys(peerConnections).forEach((uid) => {
      if (!users.includes(uid)) {
        closePeer(uid);
      }
    });
  });
}

async function connectToPeer(otherUid) {
  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections[otherUid] = pc;
  const pid = pairId(window.currentUser.uid, otherUid);
  seenIce[pid] = new Set();

  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  pc.ontrack = (event) => {
    addVideoTile(otherUid, "Friend", event.streams[0], false);
    startSpeakingDetector(otherUid, event.streams[0]);
  };

  const connDoc = db.collection("callRoom").doc("main").collection("connections").doc(pid);
  const candidateField = iAmCaller(otherUid) ? "callerCandidates" : "calleeCandidates";
  const remoteCandidateField = iAmCaller(otherUid) ? "calleeCandidates" : "callerCandidates";

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      connDoc.set(
        { [candidateField]: firebase.firestore.FieldValue.arrayUnion(JSON.stringify(event.candidate)) },
        { merge: true }
      );
    }
  };

  if (iAmCaller(otherUid)) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await connDoc.set({ offer: JSON.stringify(offer) }, { merge: true });
  }

  const unsub = connDoc.onSnapshot(async (docSnap) => {
    const data = docSnap.data();
    if (!data) return;

    if (!iAmCaller(otherUid) && data.offer && pc.signalingState === "stable" && !pc.currentRemoteDescription) {
      await pc.setRemoteDescription(JSON.parse(data.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await connDoc.set({ answer: JSON.stringify(answer) }, { merge: true });
    }

    if (iAmCaller(otherUid) && data.answer && !pc.currentRemoteDescription) {
      await pc.setRemoteDescription(JSON.parse(data.answer));
    }

    (data[remoteCandidateField] || []).forEach(async (candStr) => {
      if (!seenIce[pid].has(candStr)) {
        seenIce[pid].add(candStr);
        try {
          await pc.addIceCandidate(JSON.parse(candStr));
        } catch (e) {
          /* ignore late candidates */
        }
      }
    });
  });

  unsubscribers[otherUid] = unsub;
}

function closePeer(uid) {
  if (peerConnections[uid]) {
    peerConnections[uid].close();
    delete peerConnections[uid];
  }
  if (unsubscribers[uid]) {
    unsubscribers[uid]();
    delete unsubscribers[uid];
  }
  stopSpeakingDetector(uid);
  removeVideoTile(uid);
}

async function endCall() {
  Object.keys(peerConnections).forEach(closePeer);
  stopSpeakingDetector(window.currentUser.uid);
  if (localStream) localStream.getTracks().forEach((t) => t.stop());
  if (screenStream) screenStream.getTracks().forEach((t) => t.stop());
  document.getElementById("video-grid").innerHTML = "";
  document.getElementById("call-overlay").classList.remove("active");
  document.getElementById("mini-call-bar").classList.add("hidden");

  await callRoomRef().set(
    { activeUsers: firebase.firestore.FieldValue.arrayRemove(window.currentUser.uid) },
    { merge: true }
  );
  // Clean up this user's signaling docs so the next call starts fresh
  const snaps = await callRoomRef().collection("connections").get();
  snaps.forEach((d) => {
    if (d.id.includes(window.currentUser.uid)) d.ref.delete();
  });

  inCall = false;
}

function toggleMic() {
  micOn = !micOn;
  if (localStream) localStream.getAudioTracks().forEach((t) => (t.enabled = micOn));
  const btn = document.getElementById("mic-btn");
  btn.classList.toggle("off", !micOn);
  btn.textContent = micOn ? "🎤" : "🔇";
}

async function flipCamera() {
  if (!camOn || sharing) return; // nothing sensible to flip while camera's off or sharing screen
  const nextFacing = facingMode === "user" ? "environment" : "user";

  try {
    const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing } });
    const newTrack = newStream.getVideoTracks()[0];
    const oldTrack = localStream.getVideoTracks()[0];

    localStream.removeTrack(oldTrack);
    localStream.addTrack(newTrack);
    oldTrack.stop();
    facingMode = nextFacing;

    addVideoTile(window.currentUser.uid, "You", localStream, true);

    Object.values(peerConnections).forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (sender) sender.replaceTrack(newTrack);
    });
  } catch (e) {
    alert("Couldn't switch camera — your device may only have one.");
  }
}

function toggleCam() {
  camOn = !camOn;
  if (localStream) localStream.getVideoTracks().forEach((t) => (t.enabled = camOn));
  const btn = document.getElementById("cam-btn");
  btn.classList.toggle("off", !camOn);
  btn.textContent = camOn ? "📷" : "🚫";
}

async function toggleShare() {
  const btn = document.getElementById("share-btn");
  if (!sharing) {
    try {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    } catch (e) {
      return; // user cancelled the share picker
    }
    const screenTrack = screenStream.getVideoTracks()[0];
    Object.values(peerConnections).forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (sender) sender.replaceTrack(screenTrack);
    });
    addVideoTile(window.currentUser.uid, "You (sharing)", screenStream, true);
    document.getElementById("tile-" + window.currentUser.uid).classList.add("sharing");
    screenTrack.onended = () => toggleShare();
    sharing = true;
    btn.classList.add("share-on");
  } else {
    if (screenStream) screenStream.getTracks().forEach((t) => t.stop());
    const camTrack = localStream.getVideoTracks()[0];
    Object.values(peerConnections).forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (sender && camTrack) sender.replaceTrack(camTrack);
    });
    addVideoTile(window.currentUser.uid, "You", localStream, true);
    document.getElementById("tile-" + window.currentUser.uid).classList.remove("sharing");
    sharing = false;
    btn.classList.remove("share-on");
  }
}

document.getElementById("voice-call-btn").addEventListener("click", () => startCall(false));
document.getElementById("video-call-btn").addEventListener("click", () => startCall(true));
document.getElementById("end-call-btn").addEventListener("click", endCall);
document.getElementById("mic-btn").addEventListener("click", toggleMic);
document.getElementById("cam-btn").addEventListener("click", toggleCam);
document.getElementById("flip-cam-btn").addEventListener("click", flipCamera);
document.getElementById("share-btn").addEventListener("click", toggleShare);

// ---------- Minimize the call into a small floating bar ----------
document.getElementById("minimize-call-btn").addEventListener("click", () => {
  document.getElementById("call-overlay").classList.remove("active");
  document.getElementById("mini-call-bar").classList.remove("hidden");
});
document.getElementById("mini-expand-btn").addEventListener("click", () => {
  document.getElementById("call-overlay").classList.add("active");
  document.getElementById("mini-call-bar").classList.add("hidden");
});
document.getElementById("mini-mic-btn").addEventListener("click", () => {
  toggleMic();
  document.getElementById("mini-mic-btn").textContent = micOn ? "🎤" : "🔇";
});
document.getElementById("mini-end-btn").addEventListener("click", () => {
  endCall();
  document.getElementById("mini-call-bar").classList.add("hidden");
});

// ---------- "A call is already going" banner, visible from the chat ----------
document.getElementById("call-banner").addEventListener("click", () => {
  callRoomRef().get().then((doc) => {
    const data = doc.data();
    startCall((data && data.type) === "video");
  });
});

callRoomRef().onSnapshot((doc) => {
  const data = doc.data();
  const users = (data && data.activeUsers) || [];
  const banner = document.getElementById("call-banner");
  const iAmIn = window.currentUser && users.includes(window.currentUser.uid);

  if (users.length > 0 && !iAmIn && !inCall) {
    banner.classList.remove("hidden");
    const icon = data.type === "video" ? "🎥" : "📞";
    document.getElementById("call-banner-text").textContent =
      `${icon} ${users.length} ${users.length === 1 ? "friend is" : "friends are"} on a ${data.type || "voice"} call`;
  } else {
    banner.classList.add("hidden");
  }
});
