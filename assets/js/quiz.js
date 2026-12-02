// Test para recuperar una puerta que no abrió en su día.
// La corrección real ocurre en el servidor (submit_quiz): aquí solo se
// muestran preguntas y opciones, nunca cuál es la correcta.
// Modo "practice" (solo panel admin): corrige en el navegador con las
// preguntas locales y no gasta intentos.

import { h } from './dom.js?v=2';
import { iconEl } from './icons.js?v=2';
import { dayLabel } from './dates.js?v=2';
import { createModalShell } from './modal.js?v=2';
import { confetti } from './effects.js?v=2';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * mode: 'missed' | 'lost'
 * quiz: { enabled, count, attempts, has_questions, used }
 * practice: [{ question, options, correct }] → prueba local desde el admin
 * readOnly: vista previa pública (no puede gastar los intentos de ella)
 * onPassed(): ella aprobó; onClose(changed): se cerró (changed = hubo intento)
 */
export function openQuizModal({
  door, mode = 'missed', quiz = {}, settings = {}, api, token,
  practice = null, readOnly = false, onPassed, onClose,
}) {
  const day = door.day;
  const used = quiz.used?.[day] || 0;
  const total = Math.max(1, quiz.attempts || 1);
  let left = practice ? total : Math.max(0, total - used);
  let changed = false;
  let passed = false;

  const shell = createModalShell({
    className: 'quiz',
    label: `Test de la puerta ${day}`,
    onClose: () => (passed ? onPassed?.() : onClose?.(changed)),
  });
  const box = h('div', { class: 'quiz__box' });
  shell.dialog.append(box);

  const kicker = h('p', { class: 'modal__kicker', text: `Puerta ${day} · ${dayLabel(day)}` });
  const seal = (name, variant = '') => h('div', { class: `quiz__seal ${variant}`.trim(), 'aria-hidden': 'true' }, iconEl(name));
  const show = (...nodes) => {
    box.replaceChildren(...nodes.filter(Boolean));
    shell.dialog.parentElement.scrollTop = 0; // el que hace scroll es el fondo (.modal)
  };
  const button = (text, cls, onclick, extra = {}) => h('button', { class: `btn ${cls}`, type: 'button', text, onclick, ...extra });

  // ---------------------------------------------------------- pantallas --
  function lostScreen(text = 'No la abriste a tiempo y el test no salió bien. Ni modo: esta se queda cerrada.') {
    show(
      seal('lock', 'is-lost'),
      kicker,
      h('h2', { class: 'quiz__title', text: 'Esta puerta se quedó cerrada' }),
      h('p', { class: 'quiz__text', text }),
      button('Cerrar', 'btn--primary quiz__main', () => shell.close()),
    );
  }

  function intro() {
    if (!practice && mode === 'lost') { lostScreen(); return; }
    const hasQuestions = practice ? practice.length > 0 : quiz.has_questions;
    const n = practice ? Math.min(quiz.count || 3, practice.length) : quiz.count || 3;
    const nodes = [
      seal('lock-question'),
      kicker,
      h('h2', { class: 'quiz__title', text: 'Esta puerta se cerró' }),
      h('p', { class: 'quiz__text', text: `No la abriste el ${dayLabel(day)}, así que se cerró con llave. Para recuperarla tienes que acertar ${n === 1 ? 'una pregunta' : `las ${n} preguntas`} sobre nosotros.` }),
    ];
    if (!hasQuestions) {
      nodes.push(
        h('p', { class: 'quiz__note', text: practice ? 'Primero escribe al menos una pregunta.' : `${settings.sender_name || 'Quien te regaló el calendario'} todavía no ha preparado las preguntas. Vuelve más tarde.` }),
        button('Cerrar', 'btn--primary quiz__main', () => shell.close()),
      );
      show(...nodes);
      return;
    }
    nodes.push(h('p', { class: 'quiz__warn' },
      iconEl('hourglass'),
      left === 1
        ? 'Tienes un solo intento. Si fallas, ni modo: la puerta se queda cerrada.'
        : `Tienes ${plural(left, 'intento', 'intentos')}. Hay que acertarlas todas.`));
    if (readOnly) {
      nodes.push(
        h('p', { class: 'quiz__note', text: 'Vista previa: aquí ella haría el test. No se puede hacer desde la vista previa para no gastar sus intentos (pruébalo desde el panel, pestaña Test).' }),
        button('Cerrar', 'btn--primary quiz__main', () => shell.close()),
      );
    } else {
      nodes.push(button(practice ? 'Empezar la prueba' : 'Empezar el test', 'btn--gold quiz__main', start));
    }
    show(...nodes);
  }

  async function start(event) {
    const btn = event?.currentTarget;
    if (btn) { btn.disabled = true; btn.textContent = 'Preparando…'; }
    try {
      if (practice) {
        const picked = [...practice].sort(() => Math.random() - 0.5).slice(0, quiz.count || 3);
        runQuestions({ questions: picked.map((q, i) => ({ id: i, question: q.question, options: q.options })), picked });
        return;
      }
      const res = await api.startQuiz(token, day);
      left = res.attempts_left;
      runQuestions({ attemptId: res.attempt_id, questions: res.questions });
    } catch (err) {
      if (err.code === 'no_attempts') { lostScreen(); changed = true; return; }
      if (err.code === 'not_missed') { passed = true; shell.close(); return; }
      if (err.code === 'no_questions') { quiz.has_questions = false; intro(); return; }
      errorScreen(err, intro);
    }
  }

  function runQuestions({ attemptId, questions, picked }) {
    const answers = new Array(questions.length).fill(null);
    let i = 0;

    const render = (focusOptions = false) => {
      const q = questions[i];
      const isLast = i === questions.length - 1;
      const next = button(isLast ? 'Enviar respuestas' : 'Siguiente', 'btn--primary', () => {
        if (answers[i] == null) return;
        if (isLast) submit(); else { i += 1; render(true); }
      }, { disabled: answers[i] == null });

      const options = h('div', { class: 'quiz__options', role: 'radiogroup', 'aria-label': q.question },
        q.options.map((text, j) => h('button', {
          class: 'quiz__option', type: 'button', role: 'radio', 'aria-checked': String(answers[i] === j),
          onclick: () => { answers[i] = j; render(); box.querySelector('.quiz__nav .btn--primary')?.focus({ preventScroll: true }); },
        }, h('span', { class: 'quiz__letter', text: 'ABCD'[j] }), h('span', { text }))));

      show(
        h('div', { class: 'quiz__progress', 'aria-hidden': 'true' },
          questions.map((_, k) => h('span', { class: k < i ? 'is-done' : k === i ? 'is-current' : '' }))),
        h('p', { class: 'modal__kicker', text: `Pregunta ${i + 1} de ${questions.length}` }),
        h('h2', { class: 'quiz__question', text: q.question }),
        options,
        isLast ? h('p', { class: 'quiz__note quiz__note--small', text: practice ? 'Prueba: no cuenta para ella.' : 'Al enviar ya no hay vuelta atrás.' }) : null,
        h('div', { class: 'quiz__nav' },
          i > 0 ? button('Anterior', 'btn--ghost', () => { i -= 1; render(true); }) : h('span'),
          next),
      );
      // Al cambiar de pregunta el foco vuelve a las opciones (teclado / lector de pantalla).
      if (focusOptions) {
        (box.querySelector('.quiz__option[aria-checked="true"]') || box.querySelector('.quiz__option'))?.focus({ preventScroll: true });
      }
    };

    const submit = async () => {
      const btn = box.querySelector('.quiz__nav .btn--primary');
      if (btn) { btn.disabled = true; btn.textContent = 'Corrigiendo…'; }
      try {
        let res;
        if (practice) {
          const correct = picked.filter((q, k) => q.correct === answers[k]).length;
          res = { passed: correct === picked.length, correct, total: picked.length, attempts_left: left };
        } else {
          res = await api.submitQuiz(token, attemptId, answers);
          changed = true;
        }
        left = res.attempts_left;
        result(res);
      } catch (err) {
        if (err.code === 'attempt_closed') { changed = true; shell.close(); return; }
        errorScreen(err, () => render(true));
      }
    };

    render(true);
  }

  function result(res) {
    if (res.passed) {
      passed = !practice;
      show(
        seal('lock-open', 'is-win'),
        h('h2', { class: 'quiz__title', text: '¡Lo lograste!' }),
        h('p', { class: 'quiz__text', text: `Acertaste ${res.correct} de ${res.total}. ${practice ? 'Así lo verá ella.' : `La puerta ${day} vuelve a ser tuya.`}` }),
        button(practice ? 'Cerrar' : 'Abrir la puerta', 'btn--gold quiz__main', () => shell.close()),
      );
      confetti({ count: 140, spread: 360, power: 0.75 });
      return;
    }
    show(
      seal('mood-sad', 'is-lost'),
      h('h2', { class: 'quiz__title', text: 'Casi…' }),
      h('p', { class: 'quiz__text', text: `Acertaste ${res.correct} de ${res.total}.` }),
      h('p', { class: 'quiz__text' + (res.attempts_left > 0 ? '' : ' quiz__text--strong'), text: res.attempts_left > 0
        ? `Te ${res.attempts_left === 1 ? 'queda' : 'quedan'} ${plural(res.attempts_left, 'intento', 'intentos')}. Puedes volver a intentarlo cuando quieras.`
        : 'Ni modo: esta puerta se queda cerrada.' }),
      button('Cerrar', 'btn--primary quiz__main', () => shell.close()),
    );
  }

  function errorScreen(err, retry) {
    show(
      seal('cloud-snow', 'is-lost'),
      h('h2', { class: 'quiz__title', text: 'Algo falló' }),
      h('p', { class: 'quiz__text', text: err?.message || 'Revisa tu conexión e inténtalo otra vez.' }),
      button('Reintentar', 'btn--primary quiz__main', () => retry()),
    );
  }

  intro();
  return shell.close;
}
