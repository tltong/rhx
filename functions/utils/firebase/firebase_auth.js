const {cert, initializeApp} = require("firebase-admin/app");
const {getAuth} = require("firebase-admin/auth");
const {getFirebaseApp} = require("./firebase_ops");

function getFirebaseAuthUser(uid) {
  return getAuth(getFirebaseApp()).getUser(uid);
}

function verifyFirebaseIdToken(token) {
  return getAuth(getFirebaseApp()).verifyIdToken(token, true);
}

function initializeFirebaseServiceAccount({credentials, projectId, storageBucket}) {
  return initializeApp({credential: cert(credentials), projectId, storageBucket});
}

module.exports = {getFirebaseAuthUser, verifyFirebaseIdToken, initializeFirebaseServiceAccount};
