import './styles/main.css';
import { Game } from './game/Game';

/**
 * Fallen Realms — entry point.
 * Pure static browser app: no backend required.
 */
async function main(): Promise<void> {
  const gameRoot = document.getElementById('game-root');
  const uiRoot = document.getElementById('ui-root');
  if (!gameRoot || !uiRoot) {
    throw new Error('Missing #game-root or #ui-root');
  }

  // Loading splash
  uiRoot.innerHTML = `<div class="boot-screen">
    <h1>Fallen Realms</h1>
    <p>No magic. Only people, logistics, and time.</p>
    <p class="muted">Loading…</p>
  </div>`;

  const game = new Game(gameRoot, uiRoot);
  await game.start();

  // Expose for debug in devtools
  (window as unknown as { __fallen: Game }).__fallen = game;
}

main().catch((err) => {
  console.error(err);
  const uiRoot = document.getElementById('ui-root');
  if (uiRoot) {
    uiRoot.innerHTML = `<div class="boot-screen error">
      <h1>Failed to start</h1>
      <pre>${String(err)}</pre>
    </div>`;
  }
});
