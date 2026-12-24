import { getFirebaseApp } from "../../../utils/firebase/firebase_ops.js";

export async function confirmChildSetup(input) {
  const { data } = await getFirebaseApp().functions("us-central1").httpsCallable("guardianChildSetup")(input);
  return data;
}
