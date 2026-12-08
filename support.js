/* Optional SOL tips; never requests a signature or connects to a wallet. */
(() => {
  const get = id => document.getElementById(id);
  const dialog = get('coffee-dialog'), open = get('coffee-open'), close = get('coffee-close');
  const field = get('coffee-address'), copy = get('coffee-copy'), status = get('coffee-status');
  const initial = status.textContent;
  open.addEventListener('click', () => { status.textContent = initial; if (!dialog.open) dialog.showModal(); });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) { const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => open.focus({preventScroll:true}));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'SOL address copied. Verify it in your wallet before sending.';
    } catch {
      field.focus(); field.select(); field.setSelectionRange(0, field.value.length);
      status.textContent = 'Address selected. Use your device’s Copy action.';
    }
  });
})();
