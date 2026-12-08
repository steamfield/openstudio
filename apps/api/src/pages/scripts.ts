/** Small progressive enhancements for native account forms outside the editor bundle. */

/** Disables setup after its fields have been captured for the native POST. */
export const SETUP_SCRIPT = `<script>document.querySelector('form').addEventListener('formdata', function () {
  this.setAttribute('aria-busy', 'true');
  for (const control of this.querySelectorAll('input, button')) control.disabled = true;
  document.getElementById('creating').hidden = false;
});</script>`;

/** Preserves chart hashes and enables sign-in when the server's bounded wait expires. */
export const SIGN_IN_SCRIPT = `<script>if (location.hash) document.getElementById('next').value = location.hash;
const countdown = document.getElementById('countdown');
if (countdown) {
  const button = document.querySelector('button[type="submit"]');
  const seconds = Number(countdown.dataset.retryAfter);
  let remaining = Number.isFinite(seconds) ? Math.min(900, Math.max(0, Math.ceil(seconds))) : 0;
  const update = () => {
    button.disabled = remaining > 0;
    countdown.textContent = remaining > 0 ? 'Try again in ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0') : '';
  };
  update();
  if (remaining > 0) {
    const timer = setInterval(() => {
      remaining -= 1;
      update();
      if (remaining === 0) clearInterval(timer);
    }, 1000);
  }
}</script>`;
