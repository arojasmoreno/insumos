/** Shows a form answer. Photo and signature answers are data URLs. */
export default function AnswerValue({ value }: { value: string }) {
  if (!value) return <>—</>;
  if (value.startsWith("data:image/")) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(value)) return <span className="muted">Imagen no válida</span>;
    return <img className="answer-media" src={value} alt="Adjunto de la respuesta" />;
  }
  return <>{value}</>;
}
