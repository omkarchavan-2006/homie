// 1. Go to https://console.firebase.google.com
// 2. Create a project (free)
// 3. Project settings > General > "Your apps" > Add app > Web (</>)
// 4. Copy the config object Firebase gives you and paste the values below
// 5. In the Firebase console, enable:
//      - Build > Authentication > Sign-in method > Email/Password
//      - Build > Firestore Database > Create database (start in test mode for now)

const firebaseConfig = {
  apiKey: "AIzaSyDkMJIimq9wTQiaS9-oIFExxTv-J1KHrh4",
  authDomain: "homie-42f86.firebaseapp.com",
  projectId: "homie-42f86",
  storageBucket: "homie-42f86.firebasestorage.app",
  messagingSenderId: "1012355504154",
  appId: "1:1012355504154:web:31281a2d4d5257d923d9a3",
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();
