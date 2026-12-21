export default function Flash({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {ok ? (
        <div className="alert ok" role="status">
          {ok}
        </div>
      ) : null}
    </>
  );
}
