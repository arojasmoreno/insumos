import type { Role } from "./types";

export type HelpTopic = {
  id: string;
  title: string;
  /** Steps in plain words. One short sentence per step. */
  steps: string[];
  tip?: string;
};

/**
 * Help texts for people who have almost no practice with computers.
 * Each topic is a short list of taps/clicks, in plain words.
 */
export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "login",
    title: "Entrar en la app",
    steps: [
      "Escribe tu correo en el primer cuadro.",
      "Escribe tu contraseña en el segundo cuadro.",
      "Pulsa el botón grande «Entrar».",
      "Si te equivocas, la app te lo dice en rojo, arriba. Corrige y pulsa otra vez.",
    ],
    tip: "No compartas tu contraseña. Cada persona tiene la suya.",
  },
  {
    id: "machines",
    title: "Coger y devolver una máquina",
    steps: [
      "En el menú de la izquierda, pulsa «Máquinas».",
      "Toca el código o el nombre de la máquina que quieres.",
      "Para cogerla: responde Sí o No a las 4 preguntas grandes. Después pulsa «Confirmar: cogí la máquina».",
      "Para devolverla: abre la misma máquina, responde Sí o No a las 4 preguntas, y pulsa «Confirmar: devolví la máquina».",
      "Si al devolver dices que no funciona o que tuvo una avería, la máquina queda marcada como averiada. Un administrador la revisará.",
    ],
    tip: "El botón Sí se pone verde. El botón No se pone rojo. Así ves qué has tocado.",
  },
  {
    id: "forms",
    title: "Rellenar un formulario",
    steps: [
      "En el menú, pulsa «Formularios».",
      "Toca el formulario que te toca.",
      "Escribe o elige tu respuesta en cada pregunta.",
      "Pulsa el botón grande para guardar.",
      "Tus respuestas quedan en «Mis respuestas». Puedes cambiarlas allí.",
    ],
  },
  {
    id: "hygiene",
    title: "Plan de limpieza de hoy",
    steps: [
      "En el menú, pulsa «Plan de higiene».",
      "Elige tu centro arriba.",
      "Verás tres listas: turno de mañana, turno de tarde y turno de noche.",
      "Cada tarea dice cada cuánto se hace: a diario, cada semana, cada mes…",
      "La tabla «Extra» junta las tareas que se hacen más de una vez al mes: trimestrales, anuales…",
    ],
    tip: "En la portada, «Plan de hoy» te dice qué tareas tocan hoy, sin abrir nada.",
  },
  {
    id: "orders",
    title: "Recibir un pedido",
    steps: [
      "En el menú, pulsa «Pedidos».",
      "Toca el pedido que ha llegado.",
      "Cuenta el material con tus manos. Compara con la lista.",
      "Escribe cuánto llegó bien en cada línea y pulsa «Confirmar recepción».",
      "El material se suma solo al almacén, en fábrica o en empresa según la línea.",
    ],
    tip: "Si falta algo, escribe menos de lo pedido. El resto queda pendiente.",
  },
  {
    id: "training",
    title: "Formaciones que caducan",
    steps: [
      "En la portada ves «Hoy tienes que hacer». Allí sale quién caduca pronto.",
      "Toca el nombre del operario.",
      "En su ficha, mira la fecha de la formación y cuándo caduca.",
      "Cuando la persona haga de nuevo la formación, escribe la fecha nueva y pulsa «Renovar».",
    ],
    tip: "La app avisa un mes antes de que caduque.",
  },
  {
    id: "search",
    title: "Buscar en el menú",
    steps: [
      "Arriba del menú de la izquierda hay un cuadro que dice «Buscar».",
      "Escribe una palabra simple: máquina, pedido, formulario, limpieza…",
      "El menú deja solo lo que coincide. Pulsa lo que buscas.",
      "Para volver a ver todo, pulsa «Borrar búsqueda».",
    ],
  },
];

export function topicsForRole(role: Role): HelpTopic[] {
  if (role === "admin") return HELP_TOPICS;
  if (role === "center_admin") {
    return HELP_TOPICS.filter((t) => t.id !== "login");
  }
  return HELP_TOPICS.filter((t) => ["machines", "forms", "hygiene", "orders", "search"].includes(t.id));
}
