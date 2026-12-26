import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import app from './firebase';

const vapidKey =
  'BPYFIEqSeYNcWviXlH7Ece49Kd0Z2ALd6IpdOsgvPYPLUhZvnuoWnYErmqEGev-I19qGq0umrwjt9sFBGwutqCE';

export async function enablePushNotifications() {
  if (!(await isSupported())) {
    throw new Error('Is browser mein push notifications supported nahi hain.');
  }

  const permission = await Notification.requestPermission();

  if (permission !== 'granted') {
    throw new Error('Browser mein notification permission allow karo.');
  }

  const registration = await navigator.serviceWorker.register(
    `${import.meta.env.BASE_URL}firebase-messaging-sw.js`
  );

  const token = await getToken(getMessaging(app), {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) throw new Error('Notification token nahi mila.');

  return token;
}