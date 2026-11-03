// Android back follows the same actions as the visible game controls.
window.neonFitAndroidBack = () => {
  const focusedDialog = document.activeElement?.closest('dialog[open]');
  const dialogs = Array.from(document.querySelectorAll('dialog[open]'));
  const dialog = focusedDialog || dialogs[dialogs.length - 1];
  if (dialog) {
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    return true;
  }

  const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', bubbles: true, cancelable: true,
  }));
  const game = document.getElementById('game-screen');
  if (game && !game.hidden) {
    if (document.querySelector('.tray-slot.selected, #tray.cut-picking')) escape();
    else document.getElementById('options-button').click();
    return true;
  }
  const modes = document.getElementById('mode-select-screen');
  if (modes && !modes.hidden) {
    escape();
    return true;
  }
  // On the title screen, let Android put the task in the background.
  return false;
};
