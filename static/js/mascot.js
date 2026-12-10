/**
 * Motor modular de la mascota oficial de Skill-Path ("Ony").
 * - Evolución permanente por XP (brote -> bulbo -> sabio).
 * - Estado emocional contextual (celebrate, mentor, warning, roast, active, neutral).
 * - Renderizado encapsulado en `renderMascot` para futura migración a Lottie/SVG.
 */

import { dom, getTodayIsoDate, state } from "./state.js";

export const MASCOT_STAGE_ORDER = Object.freeze(["brote", "bulbo", "sabio"]);

export const MASCOT_STAGES = Object.freeze({
  brote: Object.freeze({
    id: "brote",
    label: "Brote",
    minXp: 0,
    maxXp: 499,
    nextStageId: "bulbo",
    nextXp: 500,
    subtitle: "Semilla curiosa en sus primeros pasos",
  }),
  bulbo: Object.freeze({
    id: "bulbo",
    label: "Bulbo",
    minXp: 500,
    maxXp: 2499,
    nextStageId: "sabio",
    nextXp: 2500,
    subtitle: "Constancia firme y raíces cada vez más fuertes",
  }),
  sabio: Object.freeze({
    id: "sabio",
    label: "Sabio",
    minXp: 2500,
    maxXp: Infinity,
    nextStageId: null,
    nextXp: null,
    subtitle: "Criterio afinado y hábito invencible",
  }),
});

export const MASCOT_MOODS = Object.freeze({
  neutral: "neutral",
  active: "active",
  mentor: "mentor",
  warning: "warning",
  roast: "roast",
  celebrate: "celebrate",
});

const VALID_SIZES = new Set(["sm", "md", "lg", "xl"]);

const MASCOT_MESSAGES = Object.freeze({
  celebrate: Object.freeze([
    "¡Eso sí fue resolver con cabeza y no con fe! Tu racha respira tranquila.",
    "Lo lograste sin saltarte pasos ni inventar leyes nuevas. Estoy impresionado.",
    "¡Punto limpio! Hasta el signo menos se portó bien contigo esta vez.",
    "Cero excusas y resultado sólido. Sigue así antes de que me acostumbre.",
    "Ese avance se sintió tan ordenado que dan ganas de enmarcar tu cuaderno.",
  ]),
  mentor: Object.freeze([
    "Tropezar aquí es parte del trato. Respira, revisa el paso anterior y vuelve a intentarlo.",
    "Tranquilo: todos hemos peleado contra un signo escondido. Estoy de tu lado, veamos qué falló.",
    "No pasa nada por equivocarse; lo importante es atrapar la trampa ahora y no en la evaluación.",
    "Buen intento. Revisa la pista con calma: casi siempre el detalle clave está dos líneas arriba.",
    "Equipo completo: tú corriges el planteamiento y yo vigilo que no se escape otro detalle.",
  ]),
  warning: Object.freeze([
    "Tu racha está mirando la puerta con sospecha. Un ejercicio corto hoy la salva.",
    "El día casi termina y tu cuaderno sigue demasiado limpio. ¿Resolvemos uno rápido?",
    "Alerta amistosa: un repaso de cinco minutos ahora evita empezar de cero mañana.",
    "Tu racha sigue viva, pero por un hilo muy delgado. Dale un empujón antes de cerrar el día.",
    "Solo falta un reto hoy para dejar la racha a salvo. Prometo no juzgar la hora.",
  ]),
  roast: Object.freeze([
    "Racha en cero. No digo que estés procrastinando, pero tu lápiz preguntó por ti.",
    "¿Descanso estratégico o te distrajiste viendo otra pestaña? Un reto corto y volvemos.",
    "Cero días seguidos es un número muy redondo, pero no del tipo que suma puntos.",
    "Tu historial de estudio está tan silencioso que se escucha el borrador respirar.",
    "Dejarlo para mañana es una tradición milenaria, aunque no suele subir el puntaje.",
  ]),
  active: Object.freeze([
    "Hoy ya cumpliste con tu dosis de práctica. Si quieres seguir, aquí sigo vigilando signos.",
    "Buen ritmo el de hoy: racha protegida y mente despierta.",
    "Me gusta verte en movimiento. Otro repaso breve y terminas el día con ventaja.",
    "Ya aseguraste tu racha de hoy; todo lo que hagas extra es pura ganancia.",
    "Constancia activada. Hasta los temas difíciles parecen menos rudos cuando practicas seguido.",
  ]),
  neutral: Object.freeze([
    "Listo cuando tú lo estés. Un tema a la vez y sin dejar cabos sueltos.",
    "¿Empezamos con algo ligero o vamos directo al tema que dejaste pendiente?",
    "Aquí sigo, observando tus avances y esperando que hoy sí revises dos veces el resultado.",
    "Diez minutos bien enfocados valen más que tres horas mirando la misma página.",
    "Tu racha sigue en pie. Un ejercicio más hoy y la mantienes en forma.",
  ]),
});

const STAGE_BONUS_MESSAGES = Object.freeze({
  brote: Object.freeze({
    active: "Todavía estoy pequeño, pero con otro repaso crecemos rápido.",
    celebrate: "Para estar en etapa Brote, ese paso te salió con mucha elegancia.",
    neutral: "Todo gran dominio empieza con un brote terco que practica todos los días.",
  }),
  bulbo: Object.freeze({
    active: "En etapa Bulbo ya no valen excusas de principiante: ¡buen ritmo!",
    celebrate: "Raíces firmes y mente despierta. Se nota el salto a Bulbo.",
    neutral: "Ya echaste buenas raíces en Bulbo; toca seguir puliendo detalles.",
  }),
  sabio: Object.freeze({
    active: "Nivel Sabio en marcha: incluso yo tengo poco que criticar hoy.",
    celebrate: "Precisión de Sabio. Limpio, directo y sin dramas innecesarios.",
    neutral: "Etapa Sabio alcanzada, aunque siempre queda algún signo travieso por vigilar.",
  }),
});

let lastRecentEvent = null;
let lastKnownStage = null;
let currentPopoverMessage = "";
let isPopoverOpen = false;
let isMascotInitialized = false;
let pokeAnimTimerId = null;
let celebratePulseTimerId = null;

export function getMascotStage(xp = 0) {
  const numericXp = Math.max(0, Number.isFinite(Number(xp)) ? Number(xp) : 0);
  if (numericXp >= MASCOT_STAGES.sabio.minXp) return "sabio";
  if (numericXp >= MASCOT_STAGES.bulbo.minXp) return "bulbo";
  return "brote";
}

export function getMascotProgress(xp = 0) {
  const xpActual = Math.max(0, Math.round(Number.isFinite(Number(xp)) ? Number(xp) : 0));
  const stageId = getMascotStage(xpActual);
  const stageInfo = MASCOT_STAGES[stageId];
  const nextStageInfo = stageInfo.nextStageId
    ? MASCOT_STAGES[stageInfo.nextStageId]
    : null;

  let percent = 100;
  let xpMissing = 0;

  if (nextStageInfo && Number.isFinite(stageInfo.nextXp)) {
    const span = Math.max(1, stageInfo.nextXp - stageInfo.minXp);
    percent = Math.max(
      0,
      Math.min(100, Math.round(((xpActual - stageInfo.minXp) / span) * 100))
    );
    xpMissing = Math.max(0, stageInfo.nextXp - xpActual);
  }

  return {
    stage: stageId,
    label: stageInfo.label,
    subtitle: stageInfo.subtitle,
    xpActual,
    minXp: stageInfo.minXp,
    nextStage: nextStageInfo ? nextStageInfo.id : null,
    nextStageLabel: nextStageInfo ? nextStageInfo.label : null,
    nextXp: stageInfo.nextXp,
    xpMissing,
    percent,
    isMaxStage: !nextStageInfo,
  };
}

export function getMascotMood({
  streak = 0,
  practicedToday = false,
  streakAtRisk = false,
  recentEvent = null,
} = {}) {
  const normalizedEvent =
    typeof recentEvent === "string" ? recentEvent.trim().toLowerCase() : "";

  if (
    normalizedEvent === MASCOT_MOODS.celebrate ||
    normalizedEvent === "exercise_completed" ||
    normalizedEvent === "challenge_completed" ||
    normalizedEvent === "exam_passed" ||
    normalizedEvent === "error_overcome" ||
    normalizedEvent === "stage_up"
  ) {
    return MASCOT_MOODS.celebrate;
  }

  if (
    normalizedEvent === MASCOT_MOODS.mentor ||
    normalizedEvent === "error" ||
    normalizedEvent === "audit_failed" ||
    normalizedEvent === "mistake"
  ) {
    return MASCOT_MOODS.mentor;
  }

  if (
    normalizedEvent === MASCOT_MOODS.roast ||
    normalizedEvent === "streak_lost" ||
    normalizedEvent === "procrastinating"
  ) {
    return MASCOT_MOODS.roast;
  }

  if (normalizedEvent === MASCOT_MOODS.warning) {
    return MASCOT_MOODS.warning;
  }
  if (normalizedEvent === MASCOT_MOODS.active) {
    return MASCOT_MOODS.active;
  }
  if (normalizedEvent === MASCOT_MOODS.neutral) {
    return MASCOT_MOODS.neutral;
  }

  if (streakAtRisk) return MASCOT_MOODS.warning;
  if (practicedToday) return MASCOT_MOODS.active;
  if (Number(streak || 0) <= 0) return MASCOT_MOODS.roast;
  return MASCOT_MOODS.neutral;
}

export function getMascotMessage(mood = "neutral", stage = "brote", options = {}) {
  const safeMood = Object.prototype.hasOwnProperty.call(MASCOT_MESSAGES, mood)
    ? mood
    : MASCOT_MOODS.neutral;
  const safeStage = Object.prototype.hasOwnProperty.call(MASCOT_STAGES, stage)
    ? stage
    : "brote";

  const pool = [...MASCOT_MESSAGES[safeMood]];
  const stageFlavor = STAGE_BONUS_MESSAGES[safeStage]?.[safeMood];
  if (stageFlavor) {
    pool.push(stageFlavor);
  }

  const exclude =
    typeof options?.excludeMessage === "string" ? options.excludeMessage.trim() : "";
  const candidates =
    exclude && pool.length > 1 ? pool.filter((msg) => msg !== exclude) : pool;

  const index = Math.floor(Math.random() * candidates.length);
  return candidates[index] || pool[0];
}

export function renderMascot(
  container,
  { stage = "brote", mood = "neutral", size = "md", animate = true, alt } = {}
) {
  if (!container) return null;

  const safeStage = Object.prototype.hasOwnProperty.call(MASCOT_STAGES, stage)
    ? stage
    : "brote";
  const safeMood = Object.prototype.hasOwnProperty.call(MASCOT_MOODS, mood)
    ? mood
    : MASCOT_MOODS.neutral;
  const safeSize = VALID_SIZES.has(size) ? size : "md";

  const wrapper = document.createElement("div");
  wrapper.className = [
    "ony-sprite",
    `ony-size-${safeSize}`,
    `ony-mood-${safeMood}`,
    animate ? "ony-animate" : "",
  ]
    .filter(Boolean)
    .join(" ");
  wrapper.dataset.stage = safeStage;
  wrapper.dataset.mood = safeMood;

  const img = document.createElement("img");
  img.className = "ony-sprite-img";
  img.src = `/static/img/mascot/${safeStage}/${safeMood}.png`;
  img.alt =
    typeof alt === "string" && alt.trim()
      ? alt.trim()
      : `Ony en etapa ${MASCOT_STAGES[safeStage].label} (${safeMood})`;
  img.decoding = "async";

  img.addEventListener("error", () => {
    if (img.dataset.fallbackApplied === "1") return;
    img.dataset.fallbackApplied = "1";
    img.src = `/static/img/mascot/${safeStage}/neutral.png`;
  });

  wrapper.appendChild(img);
  container.innerHTML = "";
  container.appendChild(wrapper);
  return wrapper;
}

function getLiveMascotContext() {
  const xp = Math.max(0, Number(state.xp || 0));
  const streak = Math.max(0, Number(state.racha || 0));
  const practicedToday = Boolean(
    state.ultima_practica && state.ultima_practica === getTodayIsoDate()
  );
  const currentHour = new Date().getHours();
  const streakAtRisk = streak > 0 && !practicedToday && currentHour >= 18;
  const progress = getMascotProgress(xp);
  const mood = getMascotMood({
    streak,
    practicedToday,
    streakAtRisk,
    recentEvent: lastRecentEvent,
  });

  return {
    xp,
    streak,
    practicedToday,
    streakAtRisk,
    progress,
    mood,
  };
}

function getStreakBtnEl() {
  return dom["btn-topbar-streak"] || document.getElementById("btn-topbar-streak");
}

function getPopoverEl() {
  return dom["mascot-popover"] || document.getElementById("mascot-popover");
}

function getEl(id) {
  return dom[id] || document.getElementById(id);
}

export function renderMascotProfileCard() {
  const { progress, mood } = getLiveMascotContext();

  const heroAvatarFrame = getEl("profile-hero-avatar-frame");
  const heroAvatarSlot = getEl("profile-hero-avatar");
  const stageBadge = getEl("profile-mascot-stage-badge");
  const xpBadge = getEl("profile-mascot-xp-badge");
  const avatarSlot = getEl("profile-mascot-avatar");
  const stageNameEl = getEl("profile-mascot-stage-name");
  const subtitleEl = getEl("profile-mascot-stage-subtitle");
  const nextLabelEl = getEl("profile-mascot-next-label");
  const progressBarEl = getEl("profile-mascot-progress-bar");
  const stagesGridEl = getEl("profile-mascot-stages");

  if (heroAvatarFrame) {
    heroAvatarFrame.classList.remove("stage-brote", "stage-bulbo", "stage-sabio");
    heroAvatarFrame.classList.add(`stage-${progress.stage}`);
  }
  if (heroAvatarSlot) {
    renderMascot(heroAvatarSlot, {
      stage: progress.stage,
      mood,
      size: "lg",
      animate: true,
      alt: `Ony en etapa ${progress.label}`,
    });
  }

  if (stageBadge) {
    stageBadge.textContent = `🌱 Etapa ${progress.label}`;
  }
  if (xpBadge) {
    xpBadge.textContent = `⚡ ${progress.xpActual} XP`;
  }
  if (stageNameEl) {
    stageNameEl.textContent = `Ony · ${progress.label}`;
  }
  if (subtitleEl) {
    subtitleEl.textContent = progress.subtitle;
  }
  if (nextLabelEl) {
    nextLabelEl.textContent = progress.isMaxStage
      ? "¡Evolución máxima alcanzada! Tu XP sigue sumando dominio."
      : `Faltan ${progress.xpMissing} XP para evolucionar a ${progress.nextStageLabel} (${progress.nextXp} XP)`;
  }
  if (progressBarEl) {
    progressBarEl.style.width = `${progress.percent}%`;
    progressBarEl.setAttribute("aria-valuenow", String(progress.percent));
  }
  if (avatarSlot) {
    renderMascot(avatarSlot, {
      stage: progress.stage,
      mood,
      size: "xl",
      animate: true,
      alt: `Ony en etapa ${progress.label}`,
    });
  }

  if (stagesGridEl) {
    stagesGridEl.innerHTML = "";
    MASCOT_STAGE_ORDER.forEach((stageId) => {
      const info = MASCOT_STAGES[stageId];
      const unlocked = progress.xpActual >= info.minXp;
      const isCurrent = progress.stage === stageId;

      const tile = document.createElement("div");
      tile.className = [
        "mascot-stage-tile",
        unlocked ? "is-unlocked" : "is-locked",
        isCurrent ? "is-current" : "",
      ]
        .filter(Boolean)
        .join(" ");
      tile.dataset.stage = stageId;

      const thumb = document.createElement("div");
      thumb.className = "mascot-stage-thumb";
      renderMascot(thumb, {
        stage: stageId,
        mood: unlocked && isCurrent ? mood : MASCOT_MOODS.neutral,
        size: "sm",
        animate: false,
        alt: unlocked ? `Ony ${info.label}` : `Etapa ${info.label} bloqueada`,
      });

      if (!unlocked) {
        const lockBadge = document.createElement("span");
        lockBadge.className = "mascot-stage-lock-badge";
        lockBadge.setAttribute("aria-hidden", "true");
        lockBadge.innerHTML = '<i class="bi bi-lock-fill"></i>';
        thumb.appendChild(lockBadge);
      }

      const nameEl = document.createElement("div");
      nameEl.className = "mascot-stage-tile-name";
      nameEl.textContent = info.label;

      const reqEl = document.createElement("div");
      reqEl.className = "mascot-stage-tile-req";
      reqEl.textContent = isCurrent
        ? "Actual"
        : unlocked
          ? "Desbloqueada"
          : `${info.minXp} XP`;

      tile.appendChild(thumb);
      tile.appendChild(nameEl);
      tile.appendChild(reqEl);
      stagesGridEl.appendChild(tile);
    });
  }
}

function renderMascotPopoverContent({ forceNewMessage = false } = {}) {
  const { streak, practicedToday, streakAtRisk, progress, mood } =
    getLiveMascotContext();

  const avatarEl = getEl("mascot-popover-avatar");
  const stageBadgeEl = getEl("mascot-popover-stage-badge");
  const streakBadgeEl = getEl("mascot-popover-streak-badge");
  const msgEl = getEl("mascot-popover-message");
  const dayStatusEl = getEl("mascot-popover-day-status");

  if (stageBadgeEl) {
    stageBadgeEl.textContent = `Ony · ${progress.label}`;
  }
  if (streakBadgeEl) {
    streakBadgeEl.textContent = `🔥 ${streak} ${streak === 1 ? "día" : "días"}`;
  }

  if (avatarEl) {
    renderMascot(avatarEl, {
      stage: progress.stage,
      mood,
      size: "md",
      animate: true,
      alt: `Ony ${progress.label} (${mood})`,
    });
  }

  if (forceNewMessage || !currentPopoverMessage) {
    currentPopoverMessage = getMascotMessage(mood, progress.stage, {
      excludeMessage: currentPopoverMessage,
    });
  }
  if (msgEl) {
    msgEl.textContent = currentPopoverMessage;
  }

  if (dayStatusEl) {
    dayStatusEl.classList.remove("is-safe", "is-risk", "is-pending");
    if (practicedToday) {
      dayStatusEl.textContent = "✅ Racha asegurada hoy";
      dayStatusEl.classList.add("is-safe");
    } else if (streakAtRisk) {
      dayStatusEl.textContent = "⏳ Tu racha vence hoy: completa un ejercicio";
      dayStatusEl.classList.add("is-risk");
    } else {
      dayStatusEl.textContent = "📝 Completa un ejercicio para mantenerla";
      dayStatusEl.classList.add("is-pending");
    }
  }
}

export function syncMascotUI({ resetEvent = false, forceNewMessage = false } = {}) {
  if (resetEvent) {
    lastRecentEvent = null;
  }

  const currentStage = getMascotStage(state.xp);
  if (
    lastKnownStage &&
    MASCOT_STAGE_ORDER.indexOf(currentStage) > MASCOT_STAGE_ORDER.indexOf(lastKnownStage)
  ) {
    lastRecentEvent = "stage_up";
  }
  lastKnownStage = currentStage;

  renderMascotPopoverContent({ forceNewMessage: forceNewMessage || resetEvent });
  renderMascotProfileCard();
}

export function openMascotPopover() {
  const popover = getPopoverEl();
  const streakBtn = getStreakBtnEl();
  if (!popover || !streakBtn) return;

  renderMascotPopoverContent({ forceNewMessage: !currentPopoverMessage });
  popover.classList.remove("d-none");
  popover.setAttribute("aria-hidden", "false");
  streakBtn.setAttribute("aria-expanded", "true");
  streakBtn.classList.add("is-popover-open");
  isPopoverOpen = true;
}

export function closeMascotPopover({ returnFocus = false } = {}) {
  const popover = getPopoverEl();
  const streakBtn = getStreakBtnEl();
  if (!popover) return;

  popover.classList.add("d-none");
  popover.setAttribute("aria-hidden", "true");
  if (streakBtn) {
    streakBtn.setAttribute("aria-expanded", "false");
    streakBtn.classList.remove("is-popover-open");
    if (returnFocus) streakBtn.focus();
  }
  isPopoverOpen = false;
}

function triggerPokeReaction() {
  const { progress, mood } = getLiveMascotContext();
  currentPopoverMessage = getMascotMessage(mood, progress.stage, {
    excludeMessage: currentPopoverMessage,
  });

  const msgEl = getEl("mascot-popover-message");
  if (msgEl) {
    msgEl.textContent = currentPopoverMessage;
  }

  const spriteEl = getEl("mascot-popover-avatar")?.querySelector(".ony-sprite");
  if (spriteEl) {
    spriteEl.classList.remove("ony-poke-pop");
    void spriteEl.offsetWidth;
    spriteEl.classList.add("ony-poke-pop");
    if (pokeAnimTimerId !== null) window.clearTimeout(pokeAnimTimerId);
    pokeAnimTimerId = window.setTimeout(() => {
      spriteEl.classList.remove("ony-poke-pop");
      pokeAnimTimerId = null;
    }, 380);
  }
}

export function notifyMascotEvent(eventType) {
  lastRecentEvent = eventType || null;
  syncMascotUI({ forceNewMessage: true });

  const mood = getMascotMood({ recentEvent: eventType });
  const streakBtn = getStreakBtnEl();
  if (mood === MASCOT_MOODS.celebrate && streakBtn) {
    streakBtn.classList.remove("is-mascot-pulse");
    void streakBtn.offsetWidth;
    streakBtn.classList.add("is-mascot-pulse");
    if (celebratePulseTimerId !== null) window.clearTimeout(celebratePulseTimerId);
    celebratePulseTimerId = window.setTimeout(() => {
      streakBtn.classList.remove("is-mascot-pulse");
      celebratePulseTimerId = null;
    }, 900);
  }
}

export function initMascotUI() {
  lastKnownStage = getMascotStage(state.xp);

  if (!isMascotInitialized) {
    isMascotInitialized = true;

    const streakBtn = getStreakBtnEl();
    const closeBtn = getEl("btn-mascot-close");
    const pokeBtn = getEl("btn-mascot-poke");

    streakBtn?.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isPopoverOpen) {
        closeMascotPopover();
      } else {
        openMascotPopover();
      }
    });

    closeBtn?.addEventListener("click", () => {
      closeMascotPopover({ returnFocus: true });
    });

    pokeBtn?.addEventListener("click", () => {
      triggerPokeReaction();
    });

    document.addEventListener("click", (event) => {
      if (!isPopoverOpen) return;
      const anchor = getEl("mascot-streak-anchor");
      if (anchor && !anchor.contains(event.target)) {
        closeMascotPopover();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && isPopoverOpen) {
        event.preventDefault();
        closeMascotPopover({ returnFocus: true });
      }
    });

    window.addEventListener("skillpath:state-updated", () => {
      syncMascotUI();
    });

    window.addEventListener("skillpath:hide-mascot-popover", () => {
      closeMascotPopover();
    });
  }

  syncMascotUI();
}
