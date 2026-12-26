self.addEventListener('push', (event) => {
  let payload = {};

  try {
    payload = event.data?.json() ?? {};
  } catch {
    return;
  }

  const notification = payload.notification ?? {};

  event.waitUntil(
    self.registration.showNotification(
      notification.title || 'Standard Fruit Products',
      {
        body: notification.body || 'Naya order aaya hai.',
      }
    )
  );
});