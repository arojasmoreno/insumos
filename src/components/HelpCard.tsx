import { topicsForRole } from "@/lib/help";
import type { Role } from "@/lib/types";

export default function HelpCard({ role, onlyIds }: { role: Role; onlyIds?: string[] }) {
  const topics = topicsForRole(role).filter((t) => !onlyIds || onlyIds.includes(t.id));
  if (!topics.length) return null;
  return (
    <details className="card help-card">
      <summary>
        <strong>❓ Ayuda: cómo se hace esto</strong>
        <span className="muted"> Toca para ver los pasos, uno a uno.</span>
      </summary>
      <div className="help-body">
        {topics.map((topic) => (
          <div key={topic.id} className="help-topic">
            <h3>{topic.title}</h3>
            <ol className="help-steps">
              {topic.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {topic.tip ? <p className="hint">💡 {topic.tip}</p> : null}
          </div>
        ))}
      </div>
    </details>
  );
}
