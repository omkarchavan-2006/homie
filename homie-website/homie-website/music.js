// ---------- Listen-together music, synced through Firestore ----------

let ytPlayer = null;
let ytReady = false;
let applyingRemoteUpdate = false;

function extractVideoId(url) {
  const patterns = [
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /v=([a-zA-Z0-9_-]{11})/,
    /embed\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = url.match(p);
    if (m) return m[1];
  }
  return null;
}

// Called automatically by the YouTube IFrame API once it loads
function onYouTubeIframeAPIReady() {
  ytPlayer = new YT.Player("yt-player", {
    height: "1",
    width: "1",
    events: {
      onReady: () => {
        ytReady = true;
        const slider = document.getElementById("music-volume");
        ytPlayer.setVolume(slider ? Number(slider.value) : 70);
      },
    },
  });
}

document.getElementById("music-volume").addEventListener("input", (e) => {
  if (ytReady) ytPlayer.setVolume(Number(e.target.value));
});

const musicStateRef = () => db.collection("musicState").doc("main");

function loadTrack() {
  const url = document.getElementById("music-url").value.trim();
  const videoId = extractVideoId(url);
  if (!videoId) return alert("That doesn't look like a YouTube link.");
  musicStateRef().set({
    videoId,
    isPlaying: true,
    position: 0,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
  });
  document.getElementById("music-url").value = "";
}

function togglePlayback() {
  musicStateRef().get().then((doc) => {
    const data = doc.data();
    if (!data || !data.videoId) return;
    musicStateRef().update({
      isPlaying: !data.isPlaying,
      position: ytReady ? ytPlayer.getCurrentTime() : 0,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  });
}

musicStateRef().onSnapshot((doc) => {
  const data = doc.data();
  if (!data || !ytReady) return;

  const btn = document.getElementById("music-toggle");
  btn.textContent = data.isPlaying ? "⏸" : "▶";

  const currentVideo = ytPlayer.getVideoData ? ytPlayer.getVideoData().video_id : null;
  if (data.videoId && data.videoId !== currentVideo) {
    ytPlayer.loadVideoById(data.videoId, data.position || 0);
    if (!data.isPlaying) setTimeout(() => ytPlayer.pauseVideo(), 400);
    return;
  }

  // Nudge back in sync if drifted more than 2 seconds from the last known position
  if (data.position != null) {
    const drift = Math.abs(ytPlayer.getCurrentTime() - data.position);
    if (drift > 2) ytPlayer.seekTo(data.position, true);
  }

  if (data.isPlaying) ytPlayer.playVideo();
  else ytPlayer.pauseVideo();
});

document.getElementById("music-load").addEventListener("click", loadTrack);
document.getElementById("music-toggle").addEventListener("click", togglePlayback);
