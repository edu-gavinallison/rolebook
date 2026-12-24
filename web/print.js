document.getElementById('print').addEventListener('click', () => window.print());

// On a wide screen the sheet is as wide as the paper, so its height says how many pages it will take.
const sheet = document.querySelector('.sheet');
if (matchMedia('(min-width: 701px)').matches) {
  const margins = 2 * 0.7 * 96;
  const page = parseFloat(getComputedStyle(sheet).minHeight) - margins;
  const pages = Math.max(1, Math.ceil((sheet.scrollHeight - margins - 2) / page));
  document.getElementById('length').textContent = pages === 1 ? 'Fits on one page.' : `About ${pages} pages.`;
}
