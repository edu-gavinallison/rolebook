const form = /** @type {HTMLFormElement} */ (document.getElementById('form'));
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = document.getElementById('error');
  error.textContent = '';
  try {
    const res = await fetch('/api/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: new FormData(form).get('token') }),
    });
    if (res.ok) return location.replace('/');
    error.textContent = (await res.json()).error;
  } catch {
    error.textContent = "Rolebook isn't answering. Is it still running?";
  }
});
