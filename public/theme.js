// Blocking, so the page never flashes the wrong theme. Kept external for the CSP.
document.documentElement.dataset.theme = localStorage.getItem('pf:theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
document.documentElement.classList.add('js'); // lets CSS hide scroll-reveal content only when JS will show it
