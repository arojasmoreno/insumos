import Link from "next/link";
import PrintButton from "@/components/PrintButton";

export type ManualSection = {
  id: string;
  title: string;
  body?: string[];
  steps?: string[];
  tip?: string;
};

export default function ManualView({
  eyebrow,
  title,
  intro,
  sections,
  otherHref,
  otherLabel,
  backHref,
  backLabel
}: {
  eyebrow: string;
  title: string;
  intro: string;
  sections: ManualSection[];
  otherHref?: string;
  otherLabel?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="manual">
      <div className="page-head">
        <div>
          <p className="manual-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
        <div className="inline no-print">
          {backHref && backLabel ? (
            <Link className="btn btn-secondary" href={backHref}>
              {backLabel}
            </Link>
          ) : null}
          {otherHref && otherLabel ? (
            <Link className="btn btn-secondary" href={otherHref}>
              {otherLabel}
            </Link>
          ) : null}
          <PrintButton />
        </div>
      </div>

      <div className="manual-layout">
        <nav className="manual-toc card no-print" aria-label="Contenido del manual">
          <strong>Contenido</strong>
          <ol>
            {sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="manual-body">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="card manual-section">
              <h2>{section.title}</h2>
              {section.body?.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.steps?.length ? (
                <ol className="manual-steps">
                  {section.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null}
              {section.tip ? <p className="manual-tip">💡 {section.tip}</p> : null}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
