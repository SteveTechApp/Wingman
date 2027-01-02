export function FinderReview({ incoming, finderReview, setFinderReview }: {
  incoming: unknown; finderReview: string; setFinderReview: (summary: string) => void;
}) {
  if (!finderReview && typeof incoming !== "string") return null;
  return (
    <section className="wm-ui-card" aria-label="Product Finder review">
      <h2>Product Finder · provisional</h2>
      {finderReview && <p>Saved for review · {finderReview}</p>}
      {typeof incoming === "string" && incoming !== finderReview && <>
        <p>{incoming}</p>
        <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setFinderReview(incoming)}>
          {finderReview ? "Replace saved search" : "Save search with room"}
        </button>
      </>}
      {finderReview && <button type="button" className="wm-ui-button wm-ui-button-secondary" onClick={() => setFinderReview("")}>Remove saved search</button>}
      <p>Confirm the room requirements, signal format and cable distances before selecting equipment. This search does not change room answers or add products.</p>
    </section>
  );
}
