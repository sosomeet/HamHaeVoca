export function bindFlashGestures(root, isAvailable) {
  let drag;
  let suppressedCard;
  root.addEventListener('pointerdown', event => {
    suppressedCard = null;
    const card = event.target.closest('.flashcard');
    if (!card || !event.isPrimary || event.button !== 0 || !isAvailable()) return;
    card.classList.remove('is-returning');
    drag = { card, id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, axis: '' };
  });
  root.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || !drag.card.isConnected) return;
    const { card } = drag;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 12) {
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      if (drag.axis === 'horizontal') card.setPointerCapture(event.pointerId);
    }
    if (drag.axis !== 'horizontal') return;
    drag.dx = dx;
    card.style.transform = `translateX(${dx}px) rotate(${Math.max(-11, Math.min(11, dx / 32))}deg)`;
    if (dx) card.parentElement.dataset.feedback = dx < 0 ? 'missed' : 'learned';
    else delete card.parentElement.dataset.feedback;
  });

  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const { card, axis, dx } = drag;
    drag = null;
    if (!card.isConnected || !axis) return;
    suppressedCard = card;
    if (axis === 'vertical') return;
    const threshold = Math.max(60, Math.min(120, card.offsetWidth * .25));
    if (event.type === 'pointerup' && Math.abs(dx) >= threshold && isAvailable()) {
      root.querySelector(`[data-action="flash-answer"][data-value="${dx > 0 ? 'yes' : 'no'}"]`)?.click();
    } else {
      card.classList.add('is-returning');
      card.style.removeProperty('transform');
      delete card.parentElement.dataset.feedback;
    }
  }

  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', endDrag);
  root.addEventListener('lostpointercapture', endDrag);
  root.addEventListener('click', event => {
    if (event.detail && suppressedCard && event.target.closest('.flashcard') === suppressedCard) {
      event.stopPropagation();
      suppressedCard = null;
    }
  }, true);
}
