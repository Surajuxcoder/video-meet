// Firebase configuration
// Replace with your own Firebase config from Firebase Console
const firebaseConfig = {
  apiKey: "AIzaSyAL8xsI22PXVCT8u2K4dd6zn_j6ugta2xQ",
  authDomain: "video-calling-57907.firebaseapp.com",
  databaseURL: "https://video-calling-57907-default-rtdb.firebaseio.com",
  projectId: "video-calling-57907",
  storageBucket: "video-calling-57907.firebasestorage.app",
  messagingSenderId: "469851362362",
  appId: "1:469851362362:web:b5c55a8081e535a3a99103",
  measurementId: "G-180Q6EL5W5"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const database = firebase.database();
const auth = firebase.auth();