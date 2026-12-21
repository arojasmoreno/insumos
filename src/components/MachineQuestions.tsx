"use client";

import { useState } from "react";

export default function MachineQuestions({
  questions,
  namePrefix = "q",
}: {
  questions: string[];
  namePrefix?: string;
}) {
  const [values, setValues] = useState<string[]>(questions.map(() => ""));
  const answered = values.filter(Boolean).length;

  return (
    <div className="machine-q-list">
      {questions.map((question, index) => {
        const value = values[index] ?? "";
        return (
          <fieldset key={question} className="machine-q">
            <legend>
              <span className="machine-q-num">{index + 1}</span> {question}
            </legend>
            <div className="machine-q-options">
              <label className={value === "si" ? "yesno yes selected" : "yesno yes"}>
                <input
                  type="radio"
                  name={`${namePrefix}${index}`}
                  value="si"
                  checked={value === "si"}
                  onChange={() => setValues((prev) => prev.map((v, i) => (i === index ? "si" : v)))}
                />
                <span aria-hidden="true">✓</span> Sí
              </label>
              <label className={value === "no" ? "yesno no selected" : "yesno no"}>
                <input
                  type="radio"
                  name={`${namePrefix}${index}`}
                  value="no"
                  checked={value === "no"}
                  onChange={() => setValues((prev) => prev.map((v, i) => (i === index ? "no" : v)))}
                />
                <span aria-hidden="true">✗</span> No
              </label>
            </div>
          </fieldset>
        );
      })}
      <p className={answered === questions.length ? "hint ok" : "hint"} role="status">
        {answered === questions.length
          ? `✓ Ya has respondido a las ${questions.length} preguntas. Ahora pulsa el botón grande para confirmar.`
          : `Has respondido a ${answered} de ${questions.length} preguntas. Toca Sí o No en cada pregunta.`}
      </p>
    </div>
  );
}
