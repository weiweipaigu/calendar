/* Visual theme only; no event, booking, storage, or network access. */
(() => {
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Taipei', hour: '2-digit', hourCycle: 'h23'
  });
  const refresh = () => {
    const hour = Number(clock.format(new Date()));
    document.documentElement.dataset.forestTheme = hour >= 6 && hour < 18 ? 'day' : 'night';
  };
  refresh();
  // Update when a visitor leaves the calendar open past dawn or dusk.
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
})();
