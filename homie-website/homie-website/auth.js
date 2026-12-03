let mode = "login"; // or "signup"

const formTitle = document.getElementById("form-title");
const nameField = document.getElementById("name-field");
const submitBtn = document.getElementById("submit-btn");
const toggleText = document.getElementById("toggle-text");
const errorBox = document.getElementById("auth-error");

function renderMode() {
  if (mode === "login") {
    formTitle.textContent = "Log in";
    nameField.classList.add("hidden");
    submitBtn.textContent = "Log in";
    toggleText.innerHTML = 'New here? <a id="toggle-link">Create an account</a>';
  } else {
    formTitle.textContent = "Create your account";
    nameField.classList.remove("hidden");
    submitBtn.textContent = "Sign up";
    toggleText.innerHTML = 'Already have an account? <a id="toggle-link">Log in</a>';
  }
  document.getElementById("toggle-link").addEventListener("click", () => {
    mode = mode === "login" ? "signup" : "login";
    errorBox.textContent = "";
    renderMode();
  });
}
renderMode();

// If already logged in, skip straight to the app
auth.onAuthStateChanged((user) => {
  if (user) window.location.href = "app.html";
});

submitBtn.addEventListener("click", async () => {
  errorBox.textContent = "";
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const displayName = document.getElementById("display-name").value.trim();

  if (!email || !password) {
    errorBox.textContent = "Enter an email and password.";
    return;
  }

  try {
    if (mode === "signup") {
      if (!displayName) {
        errorBox.textContent = "Tell your friends what to call you.";
        return;
      }
      const cred = await auth.createUserWithEmailAndPassword(email, password);
      await cred.user.updateProfile({ displayName });
      await db.collection("users").doc(cred.user.uid).set({
        displayName,
        email,
        lastActive: firebase.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      await auth.signInWithEmailAndPassword(email, password);
    }
    window.location.href = "app.html";
  } catch (err) {
    errorBox.textContent = err.message.replace("Firebase: ", "");
  }
});
