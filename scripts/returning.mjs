// First-visit validation and persistence are exercised in pilot.mjs and
// open-rooms.mjs. Driving checks start with an existing local profile.
export async function returning(page) {
  await page.addInitScript(() => {
    if (window !== top) return;
    if (location.origin === 'https://ilyachet57-svg.github.io' && !localStorage.getItem('baltym-results-v1'))
      localStorage.setItem(
        'baltym-results-v1',
        JSON.stringify({
          policy: 'off',
          key: '',
          tag: '',
          lastName: '',
          pending: [],
          local: {},
        })
      );
    const key = 'baltym-drift-v1';
    if (!localStorage.getItem(key))
      localStorage.setItem(key, JSON.stringify({ enrolled: true, country: 'KZ', name: 'Север' }));
  });
}
