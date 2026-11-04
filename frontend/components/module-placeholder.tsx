export function ModulePlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="sec">
      <div className="sec-head">
        <h2>{title}</h2>
        <span className="sec-note">coming in this module</span>
      </div>

      <div className="empty">
        <strong>This destination is a placeholder for now.</strong>
        <p>{description}</p>
      </div>
    </section>
  );
}
