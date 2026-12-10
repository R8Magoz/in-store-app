// Fixture: clean UI text. Comments may say anything — even → arrows.
/* Block comment — also exempt. */
export function Back() {
  const re = /['’]/g;
  const range = 'del 7 nov 2026 al 6 dic 2026';
  return <a href="/">{'Volver al conteo'}</a>;
}
console.log('logs are exempt — ok');
